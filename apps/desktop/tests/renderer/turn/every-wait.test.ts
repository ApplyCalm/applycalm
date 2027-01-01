// Everything an application can wait for has its card on Your turn, or a row of Other steps, so the
// page never says of one that it can't be read. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type TurnKind,
  waitingBySection,
  waitingNow,
} from "../../../src/renderer/frame/waiting-now.ts";
import type { Status, Waiting } from "../../../src/renderer/preview/model.ts";
import { waitingCards } from "../../../src/renderer/turn/waiting-cards.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import type { FeedEvent, JobView } from "../../../src/shared/job.ts";
import { at, NOW, run, view, WORDS } from "../workspace/fill-view.ts";

const HOST = "jobs.kestrel.example";
const site = { kind: "site", address: `https://${HOST}/7`, domain: HOST, at: at(2) } as const;
const yes: FeedEvent = { kind: "siteAnswer", confirmed: true, at: at(3) };
const handed = (reason: "ready_to_submit" | "login_required"): FeedEvent => ({
  kind: "handoff",
  reason,
  message: "Your turn.",
  at: at(8),
});
const form = handed("ready_to_submit");
const ended = (reason: "stopped" | "byPerson"): FeedEvent => ({ kind: "ended", reason, at: at(9) });
const tailor: FeedEvent = { kind: "tailor", cv: 1, patches: [], at: at(5) };
const FILE = { file: "cv.pdf", at: at(7) };

type Shape = Parameters<typeof view>[1];
type More = Partial<JobView>;
const waits = (events: readonly FeedEvent[], shape: Shape = {}, more: More = {}): JobView => ({
  ...view([run(events)], { fillDue: false, turnDue: false, ...shape }),
  ...more,
});

type Ask = NonNullable<JobView["approvals"]>[number]["ask"];
const asks = (ask: Ask): JobView =>
  waits(
    [{ kind: "approval", number: 1, asks: ask.kind, at: at(6) }],
    {},
    { approvals: [{ run: 1, number: 1, ask }] },
  );
const START = { id: "start", header: "Start", question: "When can you start?" };
const JOB = { company: "Orchard Lane", role: "Gardener", link: "https://orchard.example/7" };

const HELPER: JobView["helpers"][number] = {
  id: 1,
  run: 1,
  startedAt: at(4),
  workedFrom: null,
  endedAt: null,
  task: "Read the posting.",
  agent: null,
  asker: "agent",
  state: "asking",
  why: null,
  result: null,
};

/** Every wait there is, with each way an application comes to it. */
const WAITS: Readonly<Record<Waiting, readonly JobView[]>> = {
  site: [
    waits([site]),
    waits([site, yes, form], { formGone: true, siteTaken: true, needs: "siteAgain" }),
  ],
  portal: [waits([{ ...site, portal: true }])],
  frameSite: [waits([site, yes, { ...site, domain: "frame.example", framed: true, at: at(7) }])],
  cvChanges: [
    waits(
      [tailor],
      {},
      { tailored: { name: "Dana Example", headline: "Maps", language: "en", sections: [] } },
    ),
  ],
  question: [
    waits([
      { kind: "question", number: 1, question: "City?", draft: "", saveable: true, at: at(6) },
    ]),
    asks({ kind: "questions", questions: [{ ...START, options: [], other: true }] }),
  ],
  ready: [
    waits([form], { status: "ready" }),
    waits([{ kind: "pack", answers: [], note: "", ...FILE }], { status: "ready" }),
    waits([{ kind: "emailDraft", to: "a@b.example", subject: "Maps", body: "Hello", ...FILE }], {
      status: "ready",
    }),
  ],
  fit: [waits([{ kind: "fit", cv: 1, reasons: ["Maps"], at: at(4) }])],
  approval: [asks({ kind: "command", command: "ls", access: [] })],
  suggestion: [
    asks({ kind: "application", ...JOB }),
    asks({ kind: "copy" }),
    asks({ kind: "cvBack", to: 9, company: null, role: null }),
  ],
  message: [asks({ kind: "message", to: 9, company: null, role: null, text: "In May." })],
  helper: [waits([], { helpers: [HELPER] })],
  page: [waits([handed("login_required")], { turnDue: true })],
  form: [waits([handed("login_required")], { fillDue: true })],
  refill: [waits([form], { formGone: true, needs: "refill" })],
  goAhead: [
    waits(
      [],
      {},
      { family: { members: [], fork: true, notice: { sent: [], form: true, key: "7" } } },
    ),
  ],
  stopped: [waits([ended("stopped")], { needs: "failed" })],
  noCv: [waits([{ kind: "noCv", at: at(4) }], { needs: "agent" })],
  tryAgain: [waits([{ kind: "noCv", at: at(4) }], { needs: "again" })],
  provider: [
    waits([{ kind: "provider", provider: "acme.example", at: at(4) }], { needs: "agent" }),
  ],
  // The person chose the status themselves, also of one with no form at all.
  savedStatus: [
    waits([ended("byPerson")], { status: "needsYou" }),
    waits([ended("byPerson")], { status: "ready" }),
  ],
};

/** Where each wait stands on Your turn. Other steps has a row for it, and the others its card. */
const PLACES: Readonly<Record<Waiting, TurnKind>> = {
  site: "addresses",
  portal: "addresses",
  frameSite: "addresses",
  cvChanges: "changes",
  question: "questions",
  ready: "ready",
  fit: "rest",
  approval: "rest",
  suggestion: "rest",
  message: "rest",
  helper: "rest",
  page: "rest",
  form: "rest",
  refill: "rest",
  goAhead: "rest",
  stopped: "rest",
  noCv: "rest",
  tryAgain: "rest",
  provider: "rest",
  savedStatus: "rest",
};
const ROW = { id: "7", company: "Kestrel Maps", role: "Frontend Engineer", changed: NOW } as const;

/** The places of Your turn with a row for an application of `status` that waits for `waiting`. */
const placesOf = (status: Status, waiting: Waiting): TurnKind[] =>
  waitingBySection(waitingNow({ workingOn: [{ ...ROW, status, waiting }], now: NOW })).flatMap(
    ({ kind, rows }) => rows.map(() => kind),
  );

void test("each thing that waits has a card to answer it on, or a row that opens it", () => {
  for (const [name, views] of Object.entries(WAITS))
    for (const [index, one] of views.entries()) {
      const { status, waiting, feed } = applicationOf(one, WORDS, NOW);
      const which = `${name} ${String(index)}`;
      assert.equal(waiting, name, which);
      if (waiting === undefined) continue;
      const kind = PLACES[waiting];
      assert.deepEqual(placesOf(status, waiting), [kind], which);
      if (kind !== "rest") assert.equal(waitingCards(feed, kind).length, 1, which);
    }
});
