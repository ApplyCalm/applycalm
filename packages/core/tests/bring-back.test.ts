// "Bring this CV back" (T3_FEATURES row 42): the first application gets the fork's tailored CV as
// changes its person reads and switches on or off, and can give up again. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import {
  bringBack,
  bringBackOf,
  BringBackRefused,
  keepOwnCv,
  NothingBrought,
} from "../src/bring-back.ts";
import { noteHeld, noteHeldEnded } from "../src/held-forms.ts";
import { buildHandoverBrief } from "../src/helpers.ts";
import { attentionOf } from "../src/attention.ts";
import { endHeldForms, waitingForms } from "../src/closed-pages.ts";
import { deletedIn, deleteApplication } from "../src/delete.ts";
import { statusOf } from "../src/applications.ts";
import { chooseCv, dueTurn } from "../src/fit.ts";
import { chooseAnother, goOnPast } from "../src/forks.ts";
import { leaveLine } from "../src/leave-line.ts";
import { limitWaitOf, waitForReset } from "../src/limit-waits.ts";
import { preparePack } from "../src/pack.ts";
import { keepPostingAnswer } from "../src/postings.ts";
import { addRunEvent, append, endRun, runsOf, startRun } from "../src/runs.ts";
import { keepFilled } from "../src/fill.ts";
import { keepTailoring, tailoringOf, waitingTailoring } from "../src/tailor.ts";
import { askForChanges } from "../src/tailor-ask.ts";
import { moveApplication } from "../src/tracking.ts";
import { joinLine } from "../src/waiting-line.ts";
import { failure } from "./filling.ts";
import {
  anotherCv,
  approve,
  atTime,
  BOARD,
  CHANGES,
  fork,
  holdKey,
  HOST,
  inStore,
  kinds,
  MINUTE,
  NOW,
  ON_SITE,
  readyFork,
  tailored,
  yes,
} from "./family.ts";
import { inFolder } from "./folder.ts";

const LATER = NOW + 2 * MINUTE;

/** A first application and its fork, whose person had it tailored anew from another CV. */
async function pair(folder: string) {
  const id = await tailored(folder);
  const studio = await anotherCv(folder);
  const made = await fork(folder, id);
  await yes(folder, made);
  await atTime(folder, NOW, chooseAnother(made));
  await atTime(folder, NOW, chooseCv(made, studio, "de"));
  const run = await atTime(folder, NOW, startRun(made, "codex"));
  await atTime(folder, NOW, keepTailoring(run, CHANGES));
  await atTime(folder, NOW, endRun(run, "ended"));
  return { id, studio, made };
}

void test("the fork's CV and its changes wait on the person in the application it came from", () =>
  inFolder(async (folder) => {
    const { id, studio, made } = await pair(folder);
    assert.equal(await atTime(folder, LATER, bringBack(made)), id);
    const brief = () => inStore(folder, buildHandoverBrief(id));
    assert.equal((await brief()).approvedCv, null);
    const waiting = await inStore(folder, waitingTailoring(id));
    assert.deepEqual([waiting?.cv, waiting?.patches], [studio, CHANGES]);
    assert.equal((await inStore(folder, tailoringOf(id))).cv, studio);
    assert.equal(await inStore(folder, statusOf(id)), "needs_you");
    // Nothing is sent or filled with it before the person approves it there.
    assert.equal(await inStore(folder, dueTurn(id)), "none");
    await approve(folder, id, [0]);
    assert.equal((await brief()).approvedCv?.id, studio);
    assert.equal(await inStore(folder, dueTurn(id)), "fill");
    // The fork keeps its own.
    assert.deepEqual((await inStore(folder, waitingTailoring(made)))?.patches, CHANGES);
  }));

void test("a CV approved in the fork goes back with the changes its person kept", () =>
  inFolder(async (folder) => {
    const { id, made } = await pair(folder);
    await approve(folder, made, [0]);
    await atTime(folder, LATER, bringBack(made));
    assert.deepEqual((await inStore(folder, waitingTailoring(id)))?.patches, [CHANGES[0]]);
  }));

void test("the person can keep the CV they had, and nothing of the other stays", () =>
  inFolder(async (folder) => {
    const { id, made } = await pair(folder);
    const before = await inStore(folder, runsOf(id));
    const { cv } = await inStore(folder, tailoringOf(id));
    const brought = async () =>
      (await inStore(folder, runsOf(id)))
        .flatMap((run) => run.events)
        .flatMap((event) => (event.kind === "tailor" && event.brought ? [event.brought.off] : []));
    await atTime(folder, LATER, bringBack(made, [0]));
    assert.deepEqual(await brought(), [[0]]);
    // Brought twice, the second takes the first one's place.
    await atTime(folder, LATER + MINUTE, bringBack(made, [1]));
    assert.deepEqual(await brought(), [[1]]);
    await atTime(folder, LATER + MINUTE, keepOwnCv(id));
    assert.deepEqual(await inStore(folder, runsOf(id)), before);
    assert.equal((await inStore(folder, tailoringOf(id))).cv, cv);
    assert.equal(await inStore(folder, statusOf(id)), "in_progress");
    assert.equal(await inStore(folder, dueTurn(id)), "fill");
    assert.ok((await failure(folder, keepOwnCv(id))) instanceof NothingBrought);
  }));

void test("giving a CV up takes out what bringing it back wrote, and nothing else of that moment", () =>
  inFolder(async (folder) => {
    const { id, made } = await pair(folder);
    const before = await inStore(folder, runsOf(id));
    // The clock stands where the application's own CV was chosen, tailored and approved.
    await atTime(folder, NOW, bringBack(made));
    await atTime(folder, NOW, keepOwnCv(id));
    assert.deepEqual(await inStore(folder, runsOf(id)), before);
  }));

void test("a CV brought back ends the wait for a usage limit's reset, which giving it up leaves over", () =>
  inFolder(async (folder) => {
    const { id, made } = await pair(folder);
    const run = await atTime(folder, NOW, startRun(id, "codex"));
    const resetsAt = new Date(LATER + 60 * MINUTE).toISOString();
    await atTime(
      folder,
      NOW,
      endRun(run, "failed", { kind: "ended", reason: "usageLimit", resetsAt }),
    );
    assert.equal(await atTime(folder, NOW, waitForReset(id, run)), true);
    await atTime(folder, LATER, bringBack(made));
    assert.equal(await inStore(folder, limitWaitOf(id)), undefined);
    await atTime(folder, LATER, keepOwnCv(id));
    // Nothing works on it, so it must not say that it is at work.
    assert.equal(await inStore(folder, statusOf(id)), "needs_you");
    assert.equal(await inStore(folder, dueTurn(id)), "fill");
  }));

const COMMENTS = [{ index: 0, line: "Draws maps", text: "Say which maps." }];

void test("the CV the person had stays theirs to keep until they approve the one brought", () =>
  inFolder(async (folder) => {
    const { id, made } = await pair(folder);
    const before = await inStore(folder, runsOf(id));
    const { cv } = await inStore(folder, tailoringOf(id));
    await atTime(folder, LATER, bringBack(made));
    await atTime(folder, LATER, askForChanges(id, { comments: COMMENTS, dropped: [] }));
    await atTime(folder, LATER, keepOwnCv(id));
    assert.deepEqual(await inStore(folder, runsOf(id)), before);

    // The same once a turn answered the comments, whose run stays in the feed.
    await atTime(folder, LATER, bringBack(made));
    await atTime(folder, LATER, askForChanges(id, { comments: COMMENTS, dropped: [] }));
    const run = await atTime(folder, LATER, startRun(id, "codex"));
    assert.ok((await failure(folder, keepOwnCv(id))) instanceof NothingBrought);
    await atTime(folder, LATER, addRunEvent(run, { kind: "agent", text: "I named the maps." }));
    await atTime(folder, LATER, keepTailoring(run, CHANGES));
    await atTime(folder, LATER, endRun(run, "ended"));
    await atTime(folder, LATER, keepOwnCv(id));
    const after = await inStore(folder, runsOf(id));
    assert.deepEqual(after.slice(0, -1), before);
    // What the agent said stays, with the word that the CV it worked on was given up.
    assert.deepEqual(
      after.at(-1)?.events.map(({ kind }) => kind),
      ["agent", "cvGivenUp"],
    );
    assert.equal((await inStore(folder, tailoringOf(id))).cv, cv);
    assert.equal(await inStore(folder, dueTurn(id)), "fill");

    await atTime(folder, LATER, bringBack(made));
    await approve(folder, id, [0]);
    assert.ok((await failure(folder, keepOwnCv(id))) instanceof NothingBrought);
  }));

void test("the CV is given up neither past work nor while its turn waits in the line", () =>
  inFolder(async (folder) => {
    const { id, made } = await pair(folder);
    await atTime(folder, LATER, bringBack(made));
    const brought = await kinds(folder, id);
    await atTime(folder, LATER, joinLine(id, {}));
    assert.ok((await failure(folder, keepOwnCv(id))) instanceof NothingBrought);
    await atTime(folder, LATER, leaveLine(id));
    await atTime(folder, LATER, moveApplication(id, "applied"));
    assert.ok((await failure(folder, keepOwnCv(id))) instanceof NothingBrought);
    assert.equal(await inStore(folder, statusOf(id)), "applied");
    await atTime(folder, LATER, moveApplication(id, "needs_you"));
    await atTime(folder, LATER, keepPostingAnswer(id, "closed"));
    assert.ok((await failure(folder, keepOwnCv(id))) instanceof NothingBrought);
    assert.deepEqual(await kinds(folder, id), brought);
  }));

/** The person comments on the CV brought to `id`, and a turn answers. */
async function commented(folder: string, id: number) {
  await atTime(folder, LATER, askForChanges(id, { comments: COMMENTS, dropped: [] }));
  const run = await atTime(folder, LATER, startRun(id, "codex"));
  await atTime(folder, LATER, keepTailoring(run, CHANGES));
  await atTime(folder, LATER, endRun(run, "ended"));
}

const goesOn = async (folder: string, id: number) =>
  atTime(folder, LATER, goOnPast(id, await holdKey(folder, id)));

const EMAIL = { kind: "email" as const, evidence: "The posting gives an address." };
const NEXT = [
  ["a form", ON_SITE, "fill"],
  ["an email", EMAIL, "email"],
  ["a pack", BOARD, "pack"],
] as const;

for (const [what, route, next] of NEXT) {
  /** An approved application held by the notice that its copy was sent, with that one's CV brought. */
  const held = async (folder: string) => {
    const id = await tailored(folder, route);
    const made = await fork(folder, id);
    if (next === "fill") await yes(folder, made);
    await approve(folder, made, [0]);
    await atTime(folder, NOW, moveApplication(made, "applied"));
    await atTime(folder, LATER, bringBack(made));
    return id;
  };

  void test(`after a CV with comments is given up, going on past the notice starts ${what}`, () =>
    inFolder(async (folder) => {
      const id = await held(folder);
      await commented(folder, id);
      const started = await atTime(folder, LATER, keepOwnCv(id));
      assert.equal(await inStore(folder, dueTurn(id)), "none");
      assert.equal(await goesOn(folder, id), true);
      // The notice still held it, so keeping the CV started nothing by itself.
      assert.equal(started, false);
      assert.equal(await inStore(folder, dueTurn(id)), next);
      assert.equal(await inStore(folder, statusOf(id)), "in_progress");
    }));

  void test(`a CV given up after the person went on past the notice starts ${what}`, () =>
    inFolder(async (folder) => {
      const id = await held(folder);
      await commented(folder, id);
      assert.equal(await goesOn(folder, id), false);
      assert.equal(await atTime(folder, LATER, keepOwnCv(id)), true);
      assert.equal(await inStore(folder, dueTurn(id)), next);
      assert.equal(await inStore(folder, statusOf(id)), "in_progress");
    }));
}

void test("a CV given up starts no turn again that began before it and stopped", () =>
  inFolder(async (folder) => {
    const { id, made } = await pair(folder);
    const run = await atTime(folder, NOW, startRun(id, "codex"));
    await atTime(folder, NOW, endRun(run, "failed", { kind: "ended", reason: "byPerson" }));
    await atTime(folder, LATER, bringBack(made));
    await commented(folder, id);
    assert.equal(await atTime(folder, LATER, keepOwnCv(id)), false);
  }));

void test("a pack made before a CV was brought and given up is ready again", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder, BOARD);
    const made = await fork(folder, id);
    const run = await atTime(folder, NOW, startRun(id, "codex"));
    await atTime(folder, NOW, preparePack(folder, run, { answers: [], note: "Attach the CV." }));
    await atTime(folder, NOW, endRun(run, "ended"));
    const ready = await inStore(folder, attentionOf(id));
    assert.equal(ready?.kind, "ready");
    await atTime(folder, LATER, bringBack(made));
    await commented(folder, id);
    await atTime(folder, LATER, keepOwnCv(id));
    assert.deepEqual(await inStore(folder, attentionOf(id)), ready);
  }));

/** A form ended as `how`, and no note tells of the press that let it go. */
const endedAs =
  (how: { readonly sent: boolean; readonly noAnswer?: true }) =>
  async (folder: string, { id }: { readonly id: number }) => {
    const run = await atTime(folder, NOW, startRun(id, "codex"));
    const at = new Date(NOW).toISOString();
    const notes = [
      { kind: "held", form: "4f0c", site: HOST, at },
      { kind: "heldEnded", form: "4f0c", ...how, at },
    ] as const;
    await inStore(folder, append(run, notes));
    await atTime(folder, NOW, endRun(run, "ended"));
  };

const REFUSALS: readonly [
  string,
  string,
  (folder: string, ids: { id: number; made: number }) => Promise<unknown>,
][] = [
  ["was sent", "sent", (folder, { id }) => atTime(folder, NOW, moveApplication(id, "applied"))],
  [
    "is archived",
    "archived",
    (folder, { id }) => atTime(folder, NOW, moveApplication(id, "archived")),
  ],
  [
    "has a closed posting",
    "closed",
    (folder, { id }) => atTime(folder, NOW, keepPostingAnswer(id, "closed")),
  ],
  ["has a turn at work", "working", (folder, { id }) => atTime(folder, NOW, startRun(id, "codex"))],
  ["waits in the line", "working", (folder, { id }) => atTime(folder, NOW, joinLine(id, {}))],
  [
    "has its form begun with its own CV",
    "form",
    async (folder, { id }) => {
      const run = await atTime(folder, NOW, startRun(id, "codex"));
      await atTime(folder, NOW, keepFilled(run, { field: "Name", groups: [], value: "Rana" }));
      await atTime(folder, NOW, endRun(run, "ended"));
    },
  ],
  [
    "holds one form for Send it after another one ended",
    "form",
    async (folder, { id }) => {
      const run = await atTime(folder, NOW, startRun(id, "codex"));
      const at = new Date(NOW).toISOString();
      const notes = [
        { kind: "held", form: "4f0c", site: HOST, at },
        { kind: "held", form: "a1b2", site: HOST, at },
        { kind: "heldEnded", form: "a1b2", sent: false, at },
        // A later word on the CV card leaves the held form alone to tell.
        { kind: "skip", at },
      ] as const;
      await inStore(folder, append(run, notes));
      await atTime(folder, NOW, endRun(run, "ended"));
    },
  ],
  [
    "sent a step of its form with Send it",
    "form",
    async (folder, { id }) => {
      const run = await atTime(folder, NOW, startRun(id, "codex"));
      const at = new Date(NOW).toISOString();
      const notes = [
        { kind: "held", form: "4f0c", site: HOST, at },
        { kind: "heldLetGo", form: "4f0c", notApplication: true, at },
        { kind: "heldEnded", form: "4f0c", sent: true, at },
      ] as const;
      await inStore(folder, append(run, notes));
      await atTime(folder, NOW, endRun(run, "ended"));
    },
  ],
  ["sent its form, with the note of the press lost", "form", endedAs({ sent: true })],
  [
    "had no answer for its form, with the note of the press lost",
    "form",
    endedAs({ sent: false, noAnswer: true }),
  ],
];
for (const [what, reason, make] of REFUSALS)
  void test(`no CV goes back to an application that ${what}`, () =>
    inFolder(async (folder) => {
      const ids = await pair(folder);
      await make(folder, ids);
      assert.equal((await inStore(folder, bringBackOf(ids.made)))?.refused, reason);
      const before = await kinds(folder, ids.id);
      const refused = await failure(folder, bringBack(ids.made));
      assert.ok(refused instanceof BringBackRefused);
      assert.equal(refused.reason, reason);
      assert.deepEqual(await kinds(folder, ids.id), before);
    }));

for (const [how, ended] of [
  ["went with the app", Effect.flatMap(waitingForms, endHeldForms)],
  ["ended as the person left its page", "left"],
] as const)
  void test(`a CV goes back once the form that waited for Send it ${how}`, () =>
    inFolder(async (folder) => {
      const { id, made } = await pair(folder);
      const run = await atTime(folder, NOW, startRun(id, "codex"));
      await atTime(folder, NOW, noteHeld(id, { form: "4f0c", site: HOST }));
      await atTime(folder, NOW, endRun(run, "ended"));
      assert.equal((await inStore(folder, bringBackOf(made)))?.refused, "form");
      const end = ended === "left" ? noteHeldEnded(id, { form: "4f0c", sent: false }) : ended;
      await atTime(folder, LATER, end);
      assert.equal((await inStore(folder, bringBackOf(made)))?.refused, undefined);
      assert.equal(await atTime(folder, LATER, bringBack(made)), id);
      assert.equal((await inStore(folder, attentionOf(id)))?.kind, "cvChanges");
    }));

void test("only a fork with changes has a CV to bring back, to one that is there", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const made = await readyFork(folder, id);
    assert.equal(await inStore(folder, bringBackOf(id)), undefined);
    assert.equal((await inStore(folder, bringBackOf(made)))?.origin.id, id);
    await atTime(folder, NOW, deleteApplication(folder, id, deletedIn(folder, id)));
    assert.equal(await inStore(folder, bringBackOf(made)), undefined);
    assert.ok((await failure(folder, bringBack(made))) instanceof BringBackRefused);
  }));
