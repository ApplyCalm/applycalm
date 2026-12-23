// Which rows of Working on hold news the person has not seen (T3_FEATURES §2, Mark unread).
import assert from "node:assert/strict";
import { test } from "node:test";
import { isUnread, readVisits, seenNow, withUnread } from "../../../src/renderer/frame/visits.ts";

const at = (time: string) => new Date(`2026-12-23T${time}:00.000Z`);
interface More {
  readonly changed?: Date;
  readonly status?: "inProgress" | "ready";
  readonly askedAt?: Date;
}
const row = (more: More = {}) => ({
  id: "4",
  changed: at("10:00"),
  status: "needsYou" as const,
  ...more,
});

void test("a row that waits on the person since they last saw it is unread", () => {
  const visits = seenNow({}, row({ changed: at("09:00") }));
  assert.equal(isUnread(visits, row()), true);
  assert.equal(isUnread(visits, row({ status: "ready" })), true);
  assert.equal(isUnread(seenNow(visits, row()), row()), false);
});

void test("a row the person never opened, or where the agent still works, is not unread", () => {
  assert.equal(isUnread({}, row()), false);
  const visits = seenNow({}, row({ changed: at("09:00") }));
  const working = row({ status: "inProgress" });
  assert.equal(isUnread(visits, working), false);
});

void test("a row the person marks as unread stays so until they see it again", () => {
  const working = row({ status: "inProgress" });
  const marked = withUnread(seenNow({}, working), "4");
  assert.equal(isUnread(marked, working), true);
  assert.equal(isUnread(seenNow(marked, working), working), false);
});

void test("words that are no visits read as none", () => {
  assert.deepEqual(readVisits(null), {});
  assert.deepEqual(readVisits("{"), {});
  assert.deepEqual(readVisits('{"4":3}'), {});
  assert.deepEqual(readVisits('{"4":"2026-12-23T10:00:00.000Z"}'), {
    "4": "2026-12-23T10:00:00.000Z",
  });
});

void test("a row whose helper came to wait for a yes since is unread, until the person sees it", () => {
  const working = row({ status: "inProgress" });
  const seen = seenNow({}, working);
  const asks = { ...working, askedAt: at("10:05") };
  assert.equal(isUnread(seen, asks), true);
  const now = seenNow(seen, asks);
  assert.equal(isUnread(now, asks), false);
  assert.equal(isUnread(now, { ...asks, askedAt: at("10:06") }), true);
  // Once it is answered nothing waits.
  assert.equal(isUnread(seen, { ...working, changed: at("10:06") }), false);
});
