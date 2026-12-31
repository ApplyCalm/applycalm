// How the two apps call the server. One that got the server's address with its build has a call to
// make. A build without one, as anybody's own, never calls it.
import { Effect, Layer, Redacted, Schema } from "effect";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import { HttpApiClient, HttpApiMiddleware } from "effect/http-api";
import { Api } from "./api.ts";
import { AppVersion, ByKey, type DeviceKey, VERSION_HEADER } from "./caller.ts";

/** The server asks the phone's system for up to 10 seconds, so nothing is lost before this. */
const ANSWER = "15 seconds";

// Names go over this line, so it is encrypted wherever it leaves the person's own network.
const OWN = [
  /^(?:localhost|\[::1\]|(?:127|10)(?:\.\d+){3}|192\.168(?:\.\d+){2})$/u,
  /^172\.(?:1[6-9]|2\d|3[01])(?:\.\d+){2}$/u,
  // Tailscale's, 100.64.0.0/10.
  /^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])(?:\.\d+){2}$/u,
];
const safe = ({ protocol, hostname }: URL) =>
  protocol === "https:" || (protocol === "http:" && OWN.some((own) => own.test(hostname)));

/** Where a server is. A build names it, and never a person or a phone. */
const Address = Schema.URLFromString.check(
  Schema.makeFilter(safe, {
    message: "The server's address starts with https, or is of this network",
  }),
);

/** The address in `text`, or undefined for a build that was given none. */
export const addressOf = (text: string | undefined): string | undefined =>
  text === undefined || text === "" ? undefined : Schema.decodeUnknownSync(Address)(text).origin;

type Asked = string | URL | Request;
type Fetching = (input: Asked, init?: RequestInit) => Promise<Response>;

export interface ServerAt {
  readonly address: string;
  /** The version of the app that calls. */
  readonly version: string;
  readonly fetch: Fetching;
}

// Bun's types ask for a part beside the function, which nothing here calls.
const asGlobal = (fetch: Fetching) =>
  Object.assign((input: Asked, init?: RequestInit) => fetch(input, init), globalThis.fetch);

const API = HttpApiClient.make(Api);
type Client = Effect.Success<typeof API>;

const carrying = ({ version, fetch }: ServerAt, key: typeof DeviceKey.Type | undefined) =>
  Layer.mergeAll(
    FetchHttpClient.layer.pipe(
      Layer.provide(Layer.succeed(FetchHttpClient.Fetch, asGlobal(fetch))),
      // The key goes to this address alone, and nothing beside it says who calls.
      Layer.provide(
        Layer.succeed(FetchHttpClient.RequestInit, { credentials: "omit", redirect: "error" }),
      ),
    ),
    // It would put the number of a trace beside each call, and the person was told of none.
    Layer.succeed(HttpClient.TracerPropagationEnabled, false),
    HttpApiMiddleware.layerClient(ByKey, ({ next, request }) =>
      next(
        key === undefined ? request : HttpClientRequest.bearerToken(request, Redacted.value(key)),
      ),
    ),
    HttpApiMiddleware.layerClient(AppVersion, ({ next, request }) =>
      next(HttpClientRequest.setHeader(request, VERSION_HEADER, version)),
    ),
  );

/** Makes one call with the key of the phone or the computer that calls, which has none at first. */
export const askServer = <A, E>(
  server: ServerAt,
  key: typeof DeviceKey.Type | undefined,
  call: (client: Client) => Effect.Effect<A, E>,
) =>
  HttpApiClient.make(Api, { baseUrl: server.address }).pipe(
    Effect.flatMap(call),
    Effect.timeout(ANSWER),
    Effect.provide(carrying(server, key)),
  );
