// What the last ready card says of its form: that it waits, that it was or may have been sent, or that
// its page is gone with all that was filled, and whether a press then fills it again (Next 888, 893).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedEvent } from "../../../src/shared/job.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { at, filled, NOW, run, view, WORDS } from "./fill-view.ts";

// Made-up data only (AGENTS.md, rule 8).
const FILLING: readonly FeedEvent[] = [filled("First name", 3), filled("Email", 5)];
const READY = "I filled the form. Read it, then press Submit.";
const HANDED = { kind: "handoff", reason: "ready_to_submit", message: READY, at: at(30) } as const;

/** What the last ready card says of its form: whether it leads, was sent, and lost its page. */
const cardIn = (events: readonly FeedEvent[], shape: Parameters<typeof view>[1] = {}) => {
  const job = view([run([...FILLING, HANDED, ...events])], {
    fillDue: false,
    turnDue: false,
    status: "ready",
    ...shape,
  });
  const card = applicationOf(job, WORDS, NOW).feed.findLast((item) => item.kind === "ready");
  return card?.kind === "ready" ? { waits: card.waits, sent: card.sent, gone: card.gone } : card;
};
const SITE = "apply.workable.example";
const MAYBE = { kind: "maybeSent", site: SITE, at: at(35) } as const;

void test("once a form may have been sent, the ready card leads no more and says it is a record", () => {
  const maybe = { waits: undefined, sent: "maybe", gone: undefined };
  assert.deepEqual(cardIn([MAYBE]), maybe);
  const held = { kind: "held", form: "4f0c", site: SITE, at: at(32) } as const;
  const letGo = { kind: "heldLetGo", form: "4f0c", at: at(33) } as const;
  assert.deepEqual(cardIn([held, letGo]), maybe);
  // One that went nowhere, or was no application, leaves the filled one waiting.
  const waits = { waits: true, sent: undefined, gone: undefined };
  const unsent = { kind: "heldEnded", form: "4f0c", sent: false, at: at(34) } as const;
  assert.deepEqual(cardIn([held, letGo, unsent]), waits);
  assert.deepEqual(cardIn([held, { ...letGo, notApplication: true }]), waits);
});

void test("the ready card of an application that was sent says so, and one archived unsent does not", () => {
  for (const status of ["applied", "interview", "offer"] as const)
    assert.deepEqual(cardIn([], { status }), { waits: undefined, sent: "yes", gone: undefined });
  const archived = { waits: undefined, sent: undefined, gone: undefined };
  assert.deepEqual(cardIn([], { status: "archived" }), archived);
});

void test("a form filled again after one may have been sent leads, and the card before it does not", () => {
  const first = run([...FILLING, HANDED, MAYBE]);
  const again = run([{ ...HANDED, at: at(39) }], "ended", 2);
  const job = view([first, again], { fillDue: false, turnDue: false, status: "ready" });
  const cards = applicationOf(job, WORDS, NOW).feed.filter((item) => item.kind === "ready");
  assert.deepEqual(
    cards.map((card) => card.kind === "ready" && [card.waits, card.sent]),
    [
      [undefined, "maybe"],
      [true, undefined],
    ],
  );
});

void test("a filled form whose page closed offers to fill it again, unless one may have been sent", () => {
  const gone = { formGone: true } as const;
  const lost = { waits: undefined, sent: undefined, gone: "fills" };
  assert.deepEqual(cardIn([], gone), lost);
  // A message the person sent since makes the fill due by itself, and the card's button starts it.
  assert.deepEqual(cardIn([], { ...gone, fillDue: true, turnDue: true }), lost);
  assert.deepEqual(cardIn([MAYBE], gone), { ...lost, sent: "maybe", gone: "stays" });
  for (const busy of [{ working: true }, { goingOn: true }, { waitsInLine: true }] as const)
    assert.deepEqual(cardIn([], { ...gone, ...busy }), { ...lost, gone: "stays" });
  assert.equal(cardIn([], { ...gone, status: "archived" })?.gone, undefined);
});
