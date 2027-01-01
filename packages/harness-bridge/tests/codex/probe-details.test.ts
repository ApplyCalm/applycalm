// The email and plan of a Codex account, which the probe reads only when it is asked to.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { inspectCodex } from "../../src/codex/probe.ts";
import { onSession, readSession } from "./replay.ts";

const HOME = "/stand-in/home";
const answersFirst = Schema.is(Schema.Struct({ id: Schema.Literal(1), result: Schema.Unknown }));

/** The recorded session, with `account` as Codex's answer about who is signed in. */
const signedInAs = (account: object) =>
  readSession("probe-default-model").map((step) =>
    step.from === "codex" && answersFirst(step.message)
      ? { from: step.from, message: { id: 1, result: { account, requiresOpenaiAuth: true } } }
      : step,
  );

const inspect = (account: object, details?: boolean) =>
  onSession(signedInAs(account), (client) => inspectCodex(client, HOME, undefined, { details }));

// Made-up data only (AGENTS.md, rule 8).
const EMAIL = "rana@example.com";
const NONE = { email: null, plan: null };

void test("inspectCodex tells an account's email and plan only when asked", async () => {
  const work = { type: "chatgpt", email: EMAIL, planType: "plus" };
  const ordinary = await inspect(work);
  assert.ok(!("details" in ordinary));
  assert.ok(!JSON.stringify(ordinary).includes(EMAIL));
  assert.deepEqual((await inspect(work, true)).details, { email: EMAIL, plan: "plus" });
});

void test("inspectCodex reads an odd or missing email and plan as none", async () => {
  for (const given of [
    {},
    { email: null, planType: 7 },
    { email: `${EMAIL}\nReady`, planType: "x".repeat(255) },
  ])
    assert.deepEqual((await inspect({ type: "chatgpt", ...given }, true)).details, NONE);
});
