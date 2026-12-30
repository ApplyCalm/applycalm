// What a tool's own error says of the person's usage limit. The words are each vendor's, as T3
// Code's adapters read them, and no answer of the agent's is ever read this way.
import assert from "node:assert/strict";
import { test } from "node:test";
import { limitIn, limitOfError, resetIn, secondsAt } from "../src/usage-limits.ts";

void test("a tool's error that names a limit is one, and any other error is none", () => {
  for (const said of [
    "You've hit your session limit · resets 3pm",
    "Rate limit exceeded: free-models-per-day",
    "usage_limit_reached",
    "429 Too Many Requests",
    "You exceeded your current quota, please check your plan.",
  ])
    assert.deepEqual(limitIn(`  ${said} `), { said }, said);
  for (const said of ["", "   ", "Internal error", "The form limits answers to 200 characters."])
    assert.equal(limitIn(said), undefined, said);
});

void test("a reset time counts only when the error gives it with its time zone", () => {
  const said = "Usage limit reached. Resets at 2027-01-05T15:00:00+02:00.";
  assert.deepEqual(limitIn(said), { said, resetsAt: "2027-01-05T13:00:00.000Z" });
  for (const vague of ["Usage limit reached. Resets at 3pm.", "Rate limit. Retry in 5 hours."])
    assert.deepEqual(limitIn(vague), { said: vague });
});

const reset = (at: string) => limitIn(`Usage limit reached. Resets at ${at}.`);

void test("a reset on a day no calendar has gives no time, whatever its zone", () => {
  for (const at of [
    "2027-02-30T15:00:00+02:00",
    "2027-04-31T15:00:00Z",
    "2027-06-31T00:10:00+04:00",
    "2027-02-29T15:00:00Z",
  ])
    assert.deepEqual(reset(at), { said: `Usage limit reached. Resets at ${at}.` }, at);
  assert.equal(reset("2028-02-29T23:51:00-03:00")?.resetsAt, "2028-03-01T02:51:00.000Z");
  assert.equal(reset("2027-01-01T00:25:00+04:00")?.resetsAt, "2026-12-31T20:25:00.000Z");
});

void test("an error that holds another names the limit the inner one names, or the server's 429", () => {
  const said = "Rate limit exceeded";
  for (const held of [
    said,
    { error: "Internal error", data: { message: said } },
    { result: null, error: { type: "error", error: { message: said } } },
  ])
    assert.deepEqual(limitOfError(held), { said });
  // The words that tell the time say more than the ones above them.
  const timed = "Usage limit reached. Resets at 2027-01-05T15:00:00Z.";
  assert.deepEqual(limitOfError({ message: said, data: { message: timed } }), {
    said: timed,
    resetsAt: "2027-01-05T15:00:00.000Z",
  });
  assert.deepEqual(limitOfError({ status: 429 }), {}, "no words are no quote");
  assert.deepEqual(limitOfError({ error: "Busy", data: { statusCode: 429 } }), { said: "Busy" });
  for (const none of [undefined, null, 429, {}, { message: "Failed", status: 402 }])
    assert.equal(limitOfError(none), undefined);
});

void test("very long words of a tool are cut", () => {
  assert.equal(limitIn(`Rate limit ${"x".repeat(5000)}`)?.said?.length, 1000);
});

const at = (...local: [number, number, number, number, number]) => new Date(...local).toISOString();

void test("Codex's words name the time in the computer's own zone, a minute late since it drops the seconds", () => {
  const now = new Date(2026, 10, 10, 14, 30);
  assert.equal(resetIn("Try again at 3:37 PM.", now), at(2026, 10, 10, 15, 38));
  // A time already past today is tomorrow's.
  assert.equal(resetIn("or try again at 12:05 AM.", now), at(2026, 10, 11, 0, 6));
  assert.equal(resetIn("Try again at Nov 21st, 2026 12:00 PM.", now), at(2026, 10, 21, 12, 1));
  for (const none of [
    "Try again later.",
    "Try again at noon.",
    "Try again at 25:99 PM.",
    "Try again at Feb 30th, 2027 4:25 PM.",
    "Try again at Xyz 5th, 2027 4:25 PM.",
    "Try again at Jan 0th, 2027 4:25 PM.",
  ])
    assert.equal(resetIn(none, now), undefined, none);
});

void test("a time in seconds since 1970 is read, and one that is no time is left out", () => {
  assert.equal(secondsAt(1_800_000_000), "2027-01-15T08:00:00.000Z");
  for (const none of [undefined, null, 0, -5, Number.NaN, 1e300])
    assert.equal(secondsAt(none), undefined);
});
