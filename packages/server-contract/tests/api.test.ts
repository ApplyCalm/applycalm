import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { DateTime, Effect, Redacted, Schema } from "effect";
import { HttpApi, OpenApi } from "effect/http-api";
import { Api } from "../src/api.ts";
import { ByKey, VERSION_HEADER } from "../src/caller.ts";
import { DayOfUse } from "../src/counts.ts";
import { AppTooOld, KeyRefused, Outdated, TokenGone, TooMany } from "../src/refusals.ts";
import { fitsLockScreen, LockScreen, Notice, PhoneState } from "../src/sent.ts";
import {
  type Asks,
  asked,
  COMPUTER_KEY,
  LATEST,
  makeClient,
  PHONE_KEY,
  Reached,
} from "./server.ts";

type Served = Effect.Services<typeof makeClient> | Reached;

const run = <A, E>(asks: Asks, call: Effect.Effect<A, E, Served>) =>
  Effect.runPromise(call.pipe(Effect.provide(asked(asks)), Effect.scoped));

// Made-up companies and jobs only (AGENTS.md, rule 8).
const NOTICE = {
  title: "Northwind Books",
  body: "Backend Engineer: the form is ready for you to read",
  application: "12",
  replaces: "ready-12",
};
const KEY = Redacted.make(COMPUTER_KEY);
const PHONE_STATE = {
  change: LATEST,
  system: "ios",
  sandbox: true,
  notices: "ab".repeat(32),
  lockScreen: null,
  computers: [KEY],
} as const;
const ON_ANDROID = {
  change: LATEST,
  system: "android",
  notices: `cWmX0_q-1kE:APA91b${"Fz-9_".repeat(25)}`,
  computers: [KEY],
} as const;
const STATUS = { status: "status-1", card: "AtWork", token: "cd".repeat(32) };
const SHOWN = {
  shows: '{"heading":"Northwind Books waits for you"}',
  oldAt: DateTime.makeUnsafe("2026-12-31T10:05:00Z"),
  news: true,
};
const PHONE = { params: { phone: "phone-1" } };
const DAY = {
  day: "2026-12-31",
  version: "0.4.0-beta.2",
  first: { ever: false, month: false, week: true },
  system: "mac",
  language: "ar",
  tools: ["codex", "claude"],
  phone: true,
  applications: { started: 3, sent: 2 },
  searches: 1,
  turns: { done: 9, stopped: 1, failed: { limit: 1, signedOut: 0, other: 2 } },
} as const;
const ON_LOCK_SCREEN = { params: { phone: "phone-1", status: "status-1" } };

void test("a notice is passed on as the computer wrote it, with the names in it", async () => {
  const reached = await run(
    {},
    Effect.gen(function* () {
      const client = yield* makeClient;
      yield* client.sending.sendNotice({ ...PHONE, payload: NOTICE });
      return yield* Reached;
    }),
  );
  assert.deepEqual(reached, [{ phone: "phone-1", ...NOTICE }]);
});

void test("the lock screen gets what it shows, when that is old and whether it is news", async () => {
  const reached = await run(
    {},
    Effect.gen(function* () {
      const client = yield* makeClient;
      yield* client.sending.setLockScreen({ ...ON_LOCK_SCREEN, payload: SHOWN });
      return yield* Reached;
    }),
  );
  assert.deepEqual(reached, [{ phone: "phone-1", status: "status-1", ...SHOWN }]);
});

void test("the key of a computer reaches the server, and prints as nothing on the way", async () => {
  const [state] = await run(
    { key: PHONE_KEY },
    Effect.gen(function* () {
      const client = yield* makeClient;
      yield* client.phone.setPhone({ payload: PHONE_STATE });
      return yield* Reached;
    }),
  );
  assert.ok(Schema.is(PhoneState)(state));
  assert.deepEqual(state.computers.map(Redacted.value), [COMPUTER_KEY]);
  assert.doesNotMatch(JSON.stringify(state), new RegExp(COMPUTER_KEY));
});

void test("a handler hears who calls, and the key says it", async () => {
  const reached = await run(
    { key: PHONE_KEY },
    Effect.gen(function* () {
      const client = yield* makeClient;
      yield* client.phone.setPhone({ payload: PHONE_STATE });
      yield* client.phone.forget();
      return yield* Reached;
    }),
  );
  assert.deepEqual(reached, [PHONE_STATE, { device: "phone-1", kind: "phone" }]);
});

void test("a key that nobody has, or no longer, is refused", async () => {
  const refusal = await run(
    { key: "x".repeat(43) },
    Effect.flatMap(makeClient, (client) => Effect.flip(client.phone.forget())),
  );
  assert.ok(refusal instanceof KeyRefused);
});

void test("an app that is too old hears that, also before it has a key", async () => {
  const refusal = await run(
    { tooOld: true },
    Effect.flatMap(makeClient, (client) => Effect.flip(client.registering.register())),
  );
  assert.ok(refusal instanceof AppTooOld);
});

void test("a change that arrives after a later one is refused with the number of that one", async () => {
  const payload = { ...PHONE_STATE, change: LATEST - 1 };
  const refusal = await run(
    { key: PHONE_KEY },
    Effect.flatMap(makeClient, (client) => Effect.flip(client.phone.setPhone({ payload }))),
  );
  assert.ok(refusal instanceof Outdated);
  assert.equal(refusal.latest, LATEST);
});

void test("a phone says which status stands on its lock screen, and which drawing it is", () => {
  const takes = Schema.is(PhoneState);
  assert.ok(takes(PHONE_STATE));
  assert.ok(takes({ ...PHONE_STATE, lockScreen: STATUS }));
  assert.ok(!takes({ ...PHONE_STATE, lockScreen: STATUS.token }));
  assert.ok(!takes({ ...PHONE_STATE, lockScreen: { ...STATUS, card: "At work" } }));
  assert.ok(!takes({ ...PHONE_STATE, lockScreen: { ...STATUS, status: "../1" } }));
});

void test("one address of Apple's has one form, so two phones cannot both have it", () => {
  const takes = Schema.is(PhoneState);
  assert.ok(!takes({ ...PHONE_STATE, notices: PHONE_STATE.notices.toUpperCase() }));
});

void test("an Android phone gives Google's address as it is, and an iPhone Apple's", () => {
  const takes = Schema.is(PhoneState);
  assert.ok(takes(ON_ANDROID));
  assert.ok(takes({ ...ON_ANDROID, notices: null }));
  assert.ok(!takes({ ...ON_ANDROID, notices: `${ON_ANDROID.notices}/../messages` }));
  assert.ok(!takes({ ...PHONE_STATE, notices: ON_ANDROID.notices }));
});

void test("ten computers may reach a phone", () => {
  const takes = Schema.is(PhoneState);
  const ten = Array.from({ length: 10 }, () => KEY);
  assert.ok(takes({ ...PHONE_STATE, computers: ten }));
  assert.ok(!takes({ ...PHONE_STATE, computers: [...ten, KEY] }));
});

void test("the computer hears that a phone shows nothing there any more", async () => {
  const refusal = await run(
    {},
    Effect.flatMap(makeClient, (client) =>
      Effect.flip(client.sending.endLockScreen(ON_LOCK_SCREEN)),
    ),
  );
  assert.ok(refusal instanceof TokenGone);
});

void test("a refusal of too many calls says after how many seconds to come back", async () => {
  const refusal = await run(
    {},
    Effect.flatMap(makeClient, (client) => Effect.flip(client.registering.register())),
  );
  assert.ok(refusal instanceof TooMany);
  assert.equal(refusal.seconds, 60);
});

void test("a notice is no longer than a phone shows, and opens nothing but an application", () => {
  const takes = Schema.is(Notice);
  assert.ok(takes(NOTICE));
  assert.ok(!takes({ ...NOTICE, title: "" }));
  assert.ok(!takes({ ...NOTICE, title: "a".repeat(121) }));
  assert.ok(!takes({ ...NOTICE, body: "a".repeat(301) }));
  assert.ok(!takes({ ...NOTICE, application: "https://jobs.example.com" }));
});

void test("a notice about several applications names none to open", () => {
  const { application: _, ...several } = NOTICE;
  assert.ok(Schema.is(Notice)(several));
});

void test("what the lock screen shows is counted in the bytes that Apple counts", () => {
  const takes = Schema.is(LockScreen);
  const check = (shows: string, expected: boolean) => {
    assert.equal(takes({ ...SHOWN, shows }), expected);
    assert.equal(fitsLockScreen(shows), expected);
  };
  check("a".repeat(3798), true);
  check("a".repeat(3799), false);
  // An Arabic letter takes two bytes, and so does a quotation mark inside a text.
  check("ع".repeat(1900), false);
  check('"'.repeat(1900), false);
});

void test("a day of use says nothing but whole numbers and words of fixed lists", async () => {
  const reached = await run(
    { key: "x".repeat(43) },
    Effect.gen(function* () {
      const client = yield* makeClient;
      yield* client.counting.countDay({ payload: DAY });
      return yield* Reached;
    }),
  );
  assert.deepEqual(reached, [DAY]);
  const takes = Schema.is(DayOfUse);
  assert.ok(!takes({ ...DAY, system: "Northwind's Mac" }));
  assert.ok(!takes({ ...DAY, language: "Arabic, spoken in Harbour Lane" }));
  assert.ok(!takes({ ...DAY, tools: ["my own tool"] }));
  assert.ok(!takes({ ...DAY, day: "2026-12-31T10:05:00Z" }));
  assert.ok(!takes({ ...DAY, day: "2026-02-31" }));
  assert.ok(!takes({ ...DAY, version: "0.4.0-northwind" }));
  assert.ok(!takes({ ...DAY, searches: 0.5 }));
  assert.ok(!takes({ ...DAY, searches: -1 }));
  assert.ok(!takes({ ...DAY, searches: 10_001 }));
  assert.ok(!takes({ ...DAY, tools: ["codex", "codex"] }));
});

void test("a field that is not of a day of use never leaves the computer", async () => {
  const more = { ...DAY, company: "Northwind Books" };
  assert.deepEqual(Schema.encodeSync(DayOfUse)(more), DAY);
});

/** Every call of the contract, by its path, its name and whether it takes a key. */
function calls(): { path: string; name: string; keyed: boolean }[] {
  const found: ReturnType<typeof calls> = [];
  HttpApi.reflect(Api, {
    onGroup: () => undefined,
    onEndpoint: ({ endpoint, middleware }) => {
      const keyed = [...middleware].some(({ key }) => key === ByKey.key);
      found.push({ path: endpoint.path, name: endpoint.identifier, keyed });
    },
  });
  return found;
}

void test("every call stands under the first version", () => {
  assert.equal(calls().length, 7);
  for (const { path } of calls()) assert.match(path, /^\/v1\//);
});

void test("every call takes a key but the first of a phone and a day of use, which has no sender", () => {
  const open = calls().filter(({ keyed }) => !keyed);
  assert.deepEqual(
    open.map(({ name }) => name),
    ["register", "countDay"],
  );
});

void test("openapi.json names the version's header on every path", () => {
  const { paths } = OpenApi.fromApi(Api);
  const Named = Schema.Struct({
    parameters: Schema.Tuple([
      Schema.Struct({
        name: Schema.Literal(VERSION_HEADER),
        in: Schema.Literal("header"),
        required: Schema.Literal(true),
      }),
    ]),
  });
  for (const [path, item] of Object.entries(paths)) assert.ok(Schema.is(Named)(item), path);
});

void test("openapi.json says what the contract says now", () => {
  const written: unknown = JSON.parse(
    readFileSync(join(import.meta.dirname, "..", "openapi.json"), "utf8"),
  );
  const now: unknown = JSON.parse(JSON.stringify(OpenApi.fromApi(Api)));
  assert.deepEqual(written, now, "Run bun packages/server-contract/scripts/openapi.ts");
});
