// What the last ready card says of its form: that it waits, that it was or may have been sent, or that
// its page is gone with all that was filled, and whether a press then fills it again (Next 888, 893).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedEvent } from "../../../src/shared/job.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { approval, at, attached, filled, NOW, run, view, WORDS } from "./fill-view.ts";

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
const GONE = { kind: "formGone", at: at(36) } as const;
const MAYBE = { kind: "maybeSent", site: SITE, at: at(35) } as const;

void test("once a form may have been sent, the ready card leads no more and says it is a record", () => {
  const maybe = { waits: undefined, sent: "maybe", gone: undefined };
  assert.deepEqual(cardIn([MAYBE]), maybe);
  assert.deepEqual(cardIn([]), { waits: true, sent: undefined, gone: undefined });
});

void test("the ready card of an application that was sent says so, and one archived unsent does not", () => {
  for (const status of ["applied", "interview", "offer"] as const)
    assert.deepEqual(cardIn([], { status }), { waits: undefined, sent: "yes", gone: undefined });
  const archived = { waits: undefined, sent: undefined, gone: undefined };
  assert.deepEqual(cardIn([], { status: "archived" }), archived);
});

/** Whether each line about a form that may have been sent asks, and stands before a newer form. */
const lines = (runs: Parameters<typeof view>[0]) =>
  applicationOf(view(runs, { fillDue: false, status: "ready" }), WORDS, NOW).feed.flatMap((item) =>
    item.kind === "maybeSent" ? [[item.asks, item.older]] : [],
  );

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
  // Only the newest step has a main button, so the line about the form before gives its up.
  assert.deepEqual(lines([first]), [[true, undefined]]);
  assert.deepEqual(lines([first, again]), [[true, true]]);
});

void test("while the person is asked about the site again, the card of the form gives its buttons up", () => {
  const site = { kind: "site", address: `https://${SITE}/kestrel`, domain: SITE } as const;
  const yes = { kind: "siteAnswer", confirmed: true, at: at(2) } as const;
  const runs = [
    run([{ ...site, at: at(1) }, yes, ...FILLING, HANDED, { ...site, at: at(36) }], "ended", 1),
  ];
  const job = view(runs, { fillDue: false, turnDue: false, status: "needsYou", formGone: true });
  const shown = applicationOf(job, WORDS, NOW);
  assert.equal(shown.waiting, "site");
  const card = shown.feed.find((item) => item.kind === "ready");
  assert.equal(card?.kind === "ready" && card.gone, "stays");
});

void test("a filled form whose page closed offers to fill it again, unless one may have been sent", () => {
  const gone = { formGone: true } as const;
  const lost = { waits: undefined, sent: undefined, gone: "fills" };
  assert.deepEqual(cardIn([], gone), lost);
  // A message the person sent since makes the fill due by itself, and the card's button starts it.
  assert.deepEqual(cardIn([], { ...gone, fillDue: true, turnDue: true }), lost);
  // The person opened its page, and may have typed there.
  assert.deepEqual(cardIn([], { ...gone, formOpen: true }), { ...lost, gone: "opened" });
  // One that may have been sent warns first, until the person says that it did not arrive.
  assert.deepEqual(cardIn([MAYBE], gone), { ...lost, sent: "maybe", gone: "maySent" });
  assert.deepEqual(cardIn([{ ...MAYBE, notArrived: true }], gone), lost);
  assert.equal(cardIn([], { ...gone, status: "archived" })?.gone, undefined);
});

/** What the header and the sidebar say the application waits for. */
const waitingIn = (shape: Parameters<typeof view>[1], events: readonly FeedEvent[] = []) =>
  applicationOf(
    view([run([...FILLING, HANDED, ...events])], { fillDue: false, turnDue: false, ...shape }),
    WORDS,
    NOW,
  ).waiting;

void test("a form whose page closed is never ready: the header and the sidebar say to fill it again", () => {
  assert.equal(waitingIn({ status: "ready" }), "ready");
  assert.equal(waitingIn({ status: "needsYou", formGone: true, needs: "refill" }), "refill");
  // A form that may have been sent is looked for first, and not filled again.
  const looked = waitingIn({ status: "needsYou", formGone: true, needs: "form" }, [MAYBE]);
  assert.equal(looked, "form");
  const refused = [
    { kind: "site", address: `https://${SITE}/kestrel`, domain: SITE, at: at(36) },
    { kind: "siteAnswer", confirmed: false, at: at(37) },
  ] as const;
  assert.equal(waitingIn({ status: "inProgress" }, refused), undefined);
  assert.equal(cardIn(refused)?.gone, "over");
});

void test("a site taken back leaves one way on, and is confirmed no more", () => {
  const site = {
    kind: "site",
    address: `https://${SITE}/kestrel`,
    domain: SITE,
    at: at(1),
  } as const;
  const yes = { kind: "siteAnswer", confirmed: true, at: at(2) } as const;
  const shown = (shape: Parameters<typeof view>[1]) => {
    const runs = [run([site, yes, ...FILLING, HANDED], "ended", 1)];
    const job = view(runs, { fillDue: false, turnDue: false, status: "needsYou", ...shape });
    const { feed, siteConfirmed, waiting } = applicationOf(job, WORDS, NOW);
    const card = feed.find((item) => item.kind === "ready");
    return [siteConfirmed, waiting, card?.kind === "ready" ? card.gone : undefined];
  };
  assert.deepEqual(shown({ formGone: true, needs: "refill" }), [true, "refill", "fills"]);
  assert.deepEqual(shown({ formGone: true, siteTaken: true, needs: "siteAgain" }), [
    false,
    "site",
    "siteTaken",
  ]);
  assert.deepEqual(shown({ siteTaken: true }), [false, "ready", undefined]);
});

void test("after Stop the card's button is the one way to fill the form again", () => {
  const stopped = { kind: "ended", reason: "byPerson", at: at(40) } as const;
  const triesIn = (shape: Parameters<typeof view>[1]) => {
    const runs = [run([...FILLING, HANDED, GONE], "ended", 1), run([stopped], "ended", 2)];
    return applicationOf(view(runs, { status: "inProgress", ...shape }), WORDS, NOW).feed.flatMap(
      (item) => (item.kind === "ended" ? [item.onCard] : []),
    );
  };
  assert.deepEqual(triesIn({ formGone: true }), [true]);
  assert.deepEqual(triesIn({ formGone: true, siteTaken: true }), [true]);
  assert.deepEqual(triesIn({}), [undefined]);
});

void test("a form being filled again says so, and never reads as ready until it is handed over anew", () => {
  const due = { fillDue: true, turnDue: true, formGone: true } as const;
  const goneIn = (shape: Parameters<typeof view>[1]) => cardIn([GONE], { ...due, ...shape })?.gone;
  assert.equal(goneIn({ working: true }), "filling");
  assert.equal(goneIn({ goingOn: true }), "filling");
  // In the line it is going on as well, and opening the page would take it out.
  assert.equal(goneIn({ goingOn: true, waitsInLine: true }), "queued");
  // The fill stopped early: the button is back.
  assert.equal(goneIn({}), "fills");
  // The new fill gave the page over for something else, so the first form is history.
  assert.equal(cardIn([GONE], { ...due, formGone: undefined })?.gone, "over");
  const again = run([{ ...HANDED, at: at(39) }], "ended", 2);
  const job = view([run([...FILLING, HANDED, GONE]), again], { fillDue: false, status: "ready" });
  const cards = applicationOf(job, WORDS, NOW).feed.flatMap((item) =>
    item.kind === "ready" ? [[item.waits, item.gone, item.filled]] : [],
  );
  // The new form counts what was filled in it alone.
  assert.deepEqual(cards, [
    [undefined, "over", 2],
    [true, undefined, 0],
  ]);
});

void test("a CV attached to the form that is gone is not on the one filled again", () => {
  const first = run([approval, attached, HANDED, GONE], "ended", 1);
  const again = { ...HANDED, at: at(39) };
  const filesOf = (events: readonly FeedEvent[]) =>
    applicationOf(
      view([first, run(events, "ended", 2)], { fillDue: false, status: "ready" }),
      WORDS,
      NOW,
    ).feed.flatMap((item) => (item.kind === "ready" ? [item.file?.name] : []));
  assert.deepEqual(filesOf([again]), ["resume.pdf", undefined]);
  assert.deepEqual(filesOf([{ ...attached, at: at(38) }, again]), ["resume.pdf", "resume.pdf"]);
});
