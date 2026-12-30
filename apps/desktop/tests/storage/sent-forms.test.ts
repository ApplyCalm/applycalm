// The application whose tab sent a form: Applied by itself only when the page said it arrived and
// was this application's own (PRD, Journey B step 9).
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { SendEnd } from "@applycalm/browser-engine/send-watch";
import { planFollowUp } from "@applycalm/core/agent-plans";
import { statusOf } from "@applycalm/core/applications";
import { listFollowUps } from "@applycalm/core/follow-ups";
import { endRun, runsOf, startRun } from "@applycalm/core/runs";
import { keptRecord, moveApplication } from "@applycalm/core/tracking";
import { Effect } from "effect";
import { otherPosting, sentForms } from "../../src/main/sent-forms.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { approvedFill } from "./approved-fill.ts";
import { testFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const FORM = "https://apply.orchard-lane.example/jobs/4567890/apply";
const SITE = "apply.orchard-lane.example";
const runs = testFolder("sent-forms");
const ARRIVED: SendEnd = {
  outcome: "applied",
  site: SITE,
  from: [FORM],
  shownAt: [FORM],
  held: [],
};

/** What Settings says, and how many days an agent planned the follow-up for, if one did. */
type Choices = Partial<Settings> & { readonly planned?: number };
type Moves = readonly Parameters<typeof moveApplication>[1][];

const notesOf = async (workspace: Workspace, application: number) =>
  (await workspace(runsOf(application)))
    .flatMap((run) => run.events)
    .flatMap(({ kind }) => (kind === "applied" || kind === "maybeSent" ? [kind] : []));

/** Has the agent of the application's last run plan its follow-up, in a turn of its own. */
const plansFollowUp = (application: number, days: number) =>
  Effect.gen(function* () {
    const run = yield* startRun(application, "codex");
    yield* planFollowUp(run, days);
    yield* endRun(run, "ended");
  });

// A refresh must see the saved status and reminder as soon as the renderer hears of a change.
async function onRefresh(workspace: Workspace, id: number, stopped: number) {
  const [status, noted, days] = await Promise.all([
    workspace(statusOf(id)),
    notesOf(workspace, id),
    workspace(listFollowUps),
  ]);
  return { id, kept: { status, noted, stopped }, reminders: days.map(({ dueOn }) => dueOn) };
}

/**
 * Tells the watch that the form of an application ended as `end`, and gives what it kept. The
 * person moved the application `before` it left, and `meanwhile`, as it was on its way.
 */
async function after(
  end: Partial<SendEnd>,
  before: Moves = [],
  meanwhile: Moves = [],
  { planned, ...choices }: Choices = {},
) {
  const folder = mkdtempSync(join(runs, "sent-forms-"));
  const workspace = openWorkspace(folder);
  const application = await approvedFill(workspace, folder, [FORM]);
  const chooses = async (to: Moves) => {
    for (const one of to) await workspace(moveApplication(application, one));
  };
  await chooses(before);
  if (planned !== undefined) await workspace(plansFollowUp(application, planned));
  const left: number[] = [];
  const underWay = new Set<Promise<unknown>>();
  const changes: ReturnType<typeof onRefresh>[] = [];
  const failures: unknown[] = [];
  let firstRead: Promise<unknown> | undefined;
  const watch = sentForms({
    workspace: (effect) => {
      const read = workspace(effect);
      firstRead ??= read;
      return read;
    },
    settings: () => ({ language: "en", appearance: "system", ...choices }),
    runs: () => ({
      tabUser: (tab) => (tab === 3 ? application : undefined),
      leaveWork: async (id, move) => {
        left.push(id);
        await move();
        return true;
      },
      moves: new Map(),
    }),
    underWay,
    changed: (id) => changes.push(onRefresh(workspace, id, left.length)),
    failed: (error) => failures.push(error),
  });
  assert.equal(watch.begins(4), undefined, "a tab no application has tells no one");
  const tell = watch.begins(3)?.tell;
  assert.ok(tell);
  assert.ok(firstRead);
  await firstRead;
  await chooses(meanwhile);
  const saved = tell({ ...ARRIVED, ...end });
  assert.ok(underWay.size > 0);
  assert.ok(saved);
  await saved;
  assert.equal(underWay.size, 0);
  assert.deepEqual(failures, []);
  const [change] = await Promise.all(changes);
  assert.equal(changes.length, 1);
  assert.ok(change);
  assert.equal(change.id, application);
  const moves = async () =>
    (await workspace(keptRecord(folder, application))).moves.map(({ status }) => status);
  return { ...change, moves };
}

const SENT_AT = new Date(2026, 11, 26, 12).getTime();

void test("a form its page said arrived moves the application, stops its turn and sets a reminder for a week", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: SENT_AT });
  const { kept, reminders } = await after({});
  assert.deepEqual(kept, { status: "applied", noted: ["applied"], stopped: 1 });
  assert.deepEqual(reminders, ["2027-01-02"]);
});

/** The days of the reminders a form that arrived leaves, with these choices in Settings. */
async function remindersWith(choices: Choices) {
  const { reminders } = await after({}, [], [], choices);
  return reminders;
}

void test("the reminder of a form that arrived comes after the days the person chose", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: SENT_AT });
  assert.deepEqual(await remindersWith({ followUpAfterDays: 14 }), ["2027-01-09"]);
  assert.deepEqual(await remindersWith({ followUpAfterDays: 0 }), []);
});

void test("the days an agent planned take the place of the usual ones, and never bring back reminders that are off", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: SENT_AT });
  assert.deepEqual(await remindersWith({ followUpAfterDays: 14, planned: 21 }), ["2027-01-16"]);
  assert.deepEqual(await remindersWith({ followUpAfterDays: 0, planned: 21 }), []);
});

void test("a form of an application the person moved out of work moves nothing and stops nothing", async () => {
  const { kept } = await after({}, ["archived"]);
  assert.deepEqual(kept, { status: "archived", noted: [], stopped: 0 });
});

void test("a status the person chose while the form was on its way stays, and its line asks", async () => {
  const chosen = ["applied", "in_progress"] as const;
  const { kept, moves } = await after({}, [], chosen);
  assert.deepEqual(kept, ASKS);
  assert.deepEqual(await moves(), chosen);
});

const ASKS = { status: "in_progress", noted: ["maybeSent"], stopped: 0 };

for (const [what, end] of Object.entries({
  "whose page did not say it arrived": { outcome: "unclear" },
  "in a frame of another posting's": {
    from: [FORM, "https://apply.orchard-lane.example/embed?job=1234567"],
  },
  "whose thanks are on another posting's page": {
    shownAt: ["https://apply.orchard-lane.example/jobs/1234567/thanks"],
  },
  "of a site the person did not confirm": { from: ["https://jobs.example.org/apply"] },
} satisfies Record<string, Partial<SendEnd>>))
  void test(`a form ${what} moves nothing, and its line asks`, async () => {
    const { kept } = await after(end);
    assert.deepEqual(kept, ASKS);
  });

void test("an address names another posting only when both give a number and none is the same", () => {
  const own = ["https://careers.example/jobs?gh_jid=4567890"];
  assert.equal(otherPosting(["https://careers.example/apply?token=4567890"], own), false);
  assert.equal(otherPosting(["https://careers.example/apply/step-2"], own), false);
  assert.equal(otherPosting(["https://careers.example/jobs/7654321"], own), true);
  const id = "0b3c1f6e-7a55-4f0e-9d3a-1c2b3a4d5e6f";
  assert.equal(otherPosting([`https://a.example/${id}/apply`], [`https://a.example/${id}`]), false);
  assert.equal(otherPosting(["https://a.example/7654321"], ["https://a.example/maps"]), false);
});
