// What came of a press on Find jobs here, once the person may have gone on (ARCHITECTURE §6.6).
import assert from "node:assert/strict";
import { test } from "node:test";
import { asksAnew, coversList, pressNow, shownHere } from "../../../src/renderer/find/find-here.ts";

const why = (reason: "unreadable" | "private" | "signIn") =>
  ({ kind: "refused", why: reason }) as const;
const ASK = {
  kind: "ask",
  site: "jobs.example.com",
  title: "Openings",
  address: "https://jobs.example.com/jobs",
  page: null,
} as const;

void test("an answer for a page the person left shows nothing on the next one", () => {
  for (const result of [why("private"), ASK, { kind: "busy", search: "2" } as const]) {
    assert.ok(shownHere(result, { route: true, page: true }), result.kind);
    assert.ok(!shownHere(result, { route: true, page: false }), result.kind);
    assert.ok(!shownHere(result, { route: false, page: true }), result.kind);
  }
});

void test("a page that moved on by itself still says that it could not be read", () => {
  assert.ok(shownHere(why("unreadable"), { route: true, page: false }));
  assert.ok(!shownHere(why("unreadable"), { route: false, page: false }));
});

void test("after the yes to a site, a page that moved on by itself says that it asks to sign in", () => {
  const moved = { route: true, page: false };
  for (const reason of ["signIn", "private"] as const) {
    assert.ok(shownHere(why(reason), { ...moved, agreed: true }), reason);
    assert.ok(!shownHere(why(reason), moved), reason);
    assert.ok(!shownHere(why(reason), { route: false, page: false, agreed: true }), reason);
  }
  assert.ok(!shownHere(ASK, { ...moved, agreed: true }));
});

void test("a card of another search leaves this list in view, and one of the page on show covers it", () => {
  assert.ok(coversList({ search: "1" }, "1"));
  assert.ok(coversList({ search: undefined }, "1"));
  assert.ok(!coversList({ search: "2" }, "1"));
  assert.ok(!coversList(undefined, "1"));
});

const list = (now: "searching" | "reading" | "comparing" | "ended") => ({
  page: true,
  pressing: false,
  now,
});

void test("Find jobs here is off while the list that is open is read or compared", () => {
  assert.equal(pressNow(list("searching")), "searching");
  assert.equal(pressNow(list("reading")), "reading");
  assert.equal(pressNow(list("comparing")), "comparing");
  assert.equal(pressNow(list("ended")), "ready");
  assert.equal(pressNow({ page: true, pressing: false, now: undefined }), "ready");
  assert.equal(pressNow({ page: true, pressing: true, now: undefined }), "reading");
  assert.equal(pressNow({ page: false, pressing: false, now: "ended" }), "noPage");
});

void test("the question about employers comes again where their jobs would go to another AI", () => {
  const changed = { kind: "refused", why: "agentChanged" } as const;
  // It still has the employers they ticked.
  assert.deepEqual(asksAnew({ ...changed, employers: ["2"] }), ["2"]);
  assert.equal(asksAnew(changed), undefined);
  assert.equal(asksAnew({ kind: "refused", why: "away", employers: ["2"] }), undefined);
  assert.equal(asksAnew(undefined), undefined);
});
