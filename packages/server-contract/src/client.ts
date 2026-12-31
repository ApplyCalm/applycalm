// How the two apps call the server. One that got the server's address with its build has a call to
// make. A build without one, as anybody's own, never calls it.
import { Effect, Layer, Redacted } from "effect";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import { HttpApiClient, HttpApiMiddleware } from "effect/http-api";
import { Api } from "./api.ts";
import { VERSION_HEADER } from "./address.ts";
import { AppVersion, ByKey, type DeviceKey } from "./caller.ts";

/** The server asks the phone's system for up to 10 seconds, so nothing is lost before this. */
const ANSWER = "15 seconds";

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
