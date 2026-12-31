// A server of the contract that holds nothing, for the tests: it answers through the same routes,
// checks and typed client as the real one.
import { Context, Effect, Layer, Redacted } from "effect";
import { HttpClientRequest, HttpServer } from "effect/http";
import { HttpApiBuilder, HttpApiMiddleware, HttpApiTest } from "effect/http-api";
import { Api } from "../src/api.ts";
import { AppVersion, ByKey, Caller, VERSION_HEADER } from "../src/caller.ts";
import { AppTooOld, KeyRefused, Outdated, TokenGone, TooMany } from "../src/refusals.ts";

export const PHONE_KEY = "p".repeat(43);
export const COMPUTER_KEY = "c".repeat(43);

/** The last change of the phone that this server knows of. */
export const LATEST = 7;

/** What reached the handlers, in order. */
export class Reached extends Context.Service<Reached, unknown[]>()("tests/Reached") {}

const Key = Layer.succeed(
  ByKey,
  ByKey.of({
    key: Effect.fn(function* (answer, { credential }) {
      const key = Redacted.value(credential);
      if (key !== PHONE_KEY && key !== COMPUTER_KEY) return yield* new KeyRefused();
      const kind = key === PHONE_KEY ? "phone" : "computer";
      return yield* Effect.provideService(answer, Caller, { device: `${kind}-1`, kind });
    }),
  }),
);

const Version = (oldest: boolean) =>
  Layer.succeed(
    AppVersion,
    AppVersion.of((answer) => (oldest ? Effect.fail(new AppTooOld()) : answer)),
  );

const Registering = HttpApiBuilder.group(Api, "registering", (handlers) =>
  handlers.handle("register", () => Effect.fail(new TooMany({ seconds: 60 }))),
);

const Phone = HttpApiBuilder.group(
  Api,
  "phone",
  Effect.fn(function* (handlers) {
    const reached = yield* Reached;
    return handlers.handleAll({
      setPhone: ({ payload }) =>
        payload.change < LATEST
          ? Effect.fail(new Outdated({ latest: LATEST }))
          : Effect.sync(() => void reached.push(payload)),
      forget: () => Effect.map(Caller, (caller) => void reached.push(caller)),
    });
  }),
);

const Sending = HttpApiBuilder.group(
  Api,
  "sending",
  Effect.fn(function* (handlers) {
    const reached = yield* Reached;
    return handlers.handleAll({
      sendNotice: ({ params, payload }) =>
        Effect.sync(() => void reached.push({ ...params, ...payload })),
      setLockScreen: ({ params, payload }) =>
        Effect.sync(() => void reached.push({ ...params, ...payload })),
      endLockScreen: () => Effect.fail(new TokenGone()),
    });
  }),
);

const Counting = HttpApiBuilder.group(
  Api,
  "counting",
  Effect.fn(function* (handlers) {
    const reached = yield* Reached;
    return handlers.handle("countDay", ({ payload }) =>
      Effect.sync(() => void reached.push(payload)),
    );
  }),
);

export interface Asks {
  readonly key?: string;
  readonly tooOld?: boolean;
}

/** A client whose calls carry `key`, and what reached the server's handlers. */
export const asked = ({ key = COMPUTER_KEY, tooOld = false }: Asks = {}) => {
  const server = Layer.mergeAll(Registering, Phone, Sending, Counting).pipe(
    Layer.provideMerge(Layer.mergeAll(Key, Version(tooOld))),
    Layer.provideMerge(Layer.succeed(Reached, [])),
  );
  const client = Layer.mergeAll(
    HttpApiMiddleware.layerClient(ByKey, ({ next, request }) =>
      next(HttpClientRequest.bearerToken(request, key)),
    ),
    HttpApiMiddleware.layerClient(AppVersion, ({ next, request }) =>
      next(HttpClientRequest.setHeader(request, VERSION_HEADER, "0.0.1")),
    ),
  );
  return Layer.mergeAll(server, client, HttpServer.layerServices);
};

export const makeClient = HttpApiTest.groups(Api, ["registering", "phone", "sending", "counting"]);
