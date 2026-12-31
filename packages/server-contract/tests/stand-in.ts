// A server that keeps its phones and notices in memory, for the tests of the apps that call it. It
// answers a request as the real one does, through the contract's own routes and checks.
import { randomBytes } from "node:crypto";
import { Effect, Layer, Redacted } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { Api } from "../src/api.ts";
import { AppVersion, ByKey, Caller, VERSION_HEADER } from "../src/caller.ts";
import type { DayOfUse } from "../src/counts.ts";
import {
  type AppTooOld,
  KeyRefused,
  NoSuchPhone,
  type NotPassedOn,
  Outdated,
  TokenGone,
  type TooMany,
} from "../src/refusals.ts";
import type { ServerAt } from "../src/client.ts";
import type { LockScreen, Notice, PhoneState } from "../src/sent.ts";

interface Kept {
  readonly key: string;
  state?: typeof PhoneState.Type;
}

type Sent = typeof Notice.Type & { readonly phone: string };
interface Status {
  readonly phone: string;
  readonly status: string;
}

const made = () => randomBytes(32).toString("base64url");

export class StandInServer {
  readonly phones = new Map<string, Kept>();
  /** The notices it passed on. */
  readonly notices: Sent[] = [];
  /** What it passed on to a status on a lock screen, in turn. */
  readonly lockScreens: (Status & typeof LockScreen.Type)[] = [];
  /** The statuses it took off a lock screen. */
  readonly ended: Status[] = [];
  /** The days of use it counted. */
  readonly days: (typeof DayOfUse.Type)[] = [];
  /** What it says to the next calls of a computer instead, one for each. */
  readonly refuses: (NotPassedOn | TooMany | TokenGone)[] = [];
  /** Nothing answers at its address. */
  down = false;
  tooOld: AppTooOld | undefined;
  /** The version of each app that called. */
  readonly versions = new Set<string>();
  /** What came with the last call beside what it says. */
  headers = new Headers();
  readonly #handle: (request: Request) => Promise<Response>;

  constructor() {
    const routes = HttpApiBuilder.layer(Api).pipe(
      Layer.provide(
        Layer.mergeAll(this.#registering(), this.#phone(), this.#sending(), this.#counting()),
      ),
      Layer.provide(Layer.mergeAll(this.#key(), this.#version())),
      Layer.provide(HttpServer.layerServices),
    );
    this.#handle = HttpRouter.toWebHandler(routes, { disableLogger: true }).handler;
  }

  /** The way to it for an app, in place of the network. */
  readonly fetch: ServerAt["fetch"] = async (input, init) => {
    if (this.down) throw new TypeError("fetch failed");
    return this.answer(new Request(input instanceof URL ? input.href : input, init));
  };

  answer(request: Request): Promise<Response> {
    this.versions.add(request.headers.get(VERSION_HEADER) ?? "none");
    this.headers = request.headers;
    return this.#handle(request);
  }

  #key() {
    const { phones } = this;
    return Layer.succeed(
      ByKey,
      ByKey.of({
        key: Effect.fn(function* (answer, { credential }) {
          const key = Redacted.value(credential);
          for (const [device, kept] of phones) {
            if (kept.key === key)
              return yield* Effect.provideService(answer, Caller, { device, kind: "phone" });
            if (kept.state?.computers.some((one) => Redacted.value(one) === key))
              return yield* Effect.provideService(answer, Caller, { device, kind: "computer" });
          }
          return yield* new KeyRefused();
        }),
      }),
    );
  }

  #version() {
    return Layer.succeed(
      AppVersion,
      // Asked at each call, as the routes take the check itself only once.
      AppVersion.of((answer) =>
        Effect.andThen(
          Effect.suspend(() =>
            this.tooOld === undefined ? Effect.void : Effect.fail(this.tooOld),
          ),
          answer,
        ),
      ),
    );
  }

  #registering() {
    return HttpApiBuilder.group(Api, "registering", (handlers) =>
      handlers.handle("register", () =>
        Effect.sync(() => {
          const [id, key] = [made().slice(0, 21), made()];
          this.phones.set(id, { key });
          return { id, key: Redacted.make(key) };
        }),
      ),
    );
  }

  #counting() {
    return HttpApiBuilder.group(Api, "counting", (handlers) =>
      handlers.handle("countDay", ({ payload }) => Effect.sync(() => void this.days.push(payload))),
    );
  }

  #phone() {
    const { phones } = this;
    /** The phone whose own key this is. */
    const own = Effect.gen(function* () {
      const { device, kind } = yield* Caller;
      return kind === "phone" ? device : yield* new KeyRefused();
    });
    return HttpApiBuilder.group(Api, "phone", (handlers) =>
      handlers.handleAll({
        setPhone: Effect.fn(function* ({ payload }) {
          const kept = phones.get(yield* own) ?? (yield* Effect.die("Its key is known"));
          if (kept.state !== undefined && payload.change < kept.state.change)
            yield* new Outdated({ latest: kept.state.change });
          kept.state = payload;
        }),
        forget: () => Effect.map(own, (device) => void phones.delete(device)),
      }),
    );
  }

  #sending() {
    const { phones, notices, refuses, lockScreens, ended } = this;
    /** What `phone` said of itself, for a computer that may reach it. */
    const reached = Effect.fn(function* (phone: string) {
      const { device, kind } = yield* Caller;
      if (kind !== "computer" || device !== phone) yield* new NoSuchPhone();
      const refusal = refuses.shift();
      if (refusal !== undefined) yield* refusal;
      return phones.get(device)?.state;
    });
    const stands = Effect.fn(function* ({ phone, status }: Status) {
      const state = yield* reached(phone);
      const stood = state?.system === "ios" ? state.lockScreen : null;
      if (stood?.status !== status) yield* new TokenGone();
    });
    return HttpApiBuilder.group(Api, "sending", (handlers) =>
      handlers.handleAll({
        sendNotice: Effect.fn(function* ({ params, payload }) {
          const state = yield* reached(params.phone);
          if ((state?.notices ?? null) === null) yield* new TokenGone();
          notices.push({ ...params, ...payload });
        }),
        setLockScreen: Effect.fn(function* ({ params, payload }) {
          yield* stands(params);
          lockScreens.push({ ...params, ...payload });
        }),
        endLockScreen: Effect.fn(function* ({ params }) {
          yield* stands(params);
          ended.push(params);
        }),
      }),
    );
  }
}
