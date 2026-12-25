// The application whose tab sent a form: Applied by itself only when the page said it arrived and
// was this application's own (PRD, Journey B step 9).
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { SendEnd } from "@applycalm/browser-engine/send-watch";
import { statusOf } from "@applycalm/core/applications";
import { listFollowUps } from "@applycalm/core/follow-ups";
import { runsOf } from "@applycalm/core/runs";
import { keptRecord, moveApplication } from "@applycalm/core/tracking";
import { otherPosting, sentForms } from "../../src/main/sent-forms.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { dayAfter } from "../../src/shared/follow-ups.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { approvedFill } from "./approved-fill.ts";
import { testFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const FORM = "https://apply.orchard-lane.example/jobs/4567890/apply";
const SITE = "apply.orchard-lane.example";
const runs = testFolder("sent-forms");

type Moves = readonly Parameters<typeof moveApplication>[1][];

/**
 * Tells the watch that the form of an application ended as `end`, and gives what it kept. The
 * person moved the application `before` it left, and `meanwhile`, as it was on its way.
 */
async function after(
  end: Partial<SendEnd>,
  before: Moves = [],
  meanwhile: Moves = [],
  choices: Partial<Settings> = {},
) {
  const folder = mkdtempSync(join(runs, "sent-forms-"));
  const workspace = openWorkspace(folder);
  const application = await approvedFill(workspace, folder, [FORM]);
  const chooses = async (to: Moves) => {
    for (const one of to) await workspace(moveApplication(application, one));
  };
  await chooses(before);
  const left: number[] = [];
  const settled = Promise.withResolvers<void>();
  const reads: Promise<unknown>[] = [];
  const watch = sentForms({
    workspace: (effect) => {
      const read = workspace(effect);
      reads.push(read);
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
    changed: () => settled.resolve(),
    failed: settled.reject,
  });
  assert.equal(watch.begins(4), undefined, "a tab no application has tells no one");
  const tell = watch.begins(3);
  await reads[0];
  await chooses(meanwhile);
  tell?.({ outcome: "applied", site: SITE, from: [FORM], shownAt: [FORM], held: [], ...end });
  const kept = async () => ({
    status: await workspace(statusOf(application)),
    noted: (await workspace(runsOf(application)))
      .flatMap((run) => run.events)
      .flatMap(({ kind }) => (kind === "applied" || kind === "maybeSent" ? [kind] : [])),
    stopped: left.length,
  });
  const moves = async () =>
    (await workspace(keptRecord(folder, application))).moves.map(({ status }) => status);
  // The watch reads the last move as the form leaves, and the status as its end comes.
  const readStatus = async () => {
    while (reads.length < 2) await new Promise((done) => setImmediate(done));
    await reads[1];
  };
  const reminders = async () => (await workspace(listFollowUps)).map(({ dueOn }) => dueOn);
  return { settled: settled.promise, readStatus, kept, moves, reminders };
}

void test("a form its page said arrived moves the application and stops its turn", async () => {
  const { settled, kept } = await after({});
  await settled;
  assert.deepEqual(await kept(), { status: "applied", noted: ["applied"], stopped: 1 });
});

/** The days of the reminders a form that arrived leaves, with these choices in Settings. */
async function remindersWith(choices: Partial<Settings>) {
  const { settled, reminders } = await after({}, [], [], choices);
  await settled;
  return reminders();
}

void test("the reminder of a form that arrived comes after the days the person chose", async () => {
  const now = new Date();
  const [usual, longer, off] = [
    await remindersWith({}),
    await remindersWith({ followUpAfterDays: 14 }),
    await remindersWith({ followUpAfterDays: 0 }),
  ];
  // A test that runs over midnight sees the day after.
  const either = (count: number) => [dayAfter(now, count), dayAfter(new Date(), count)];
  assert.ok(either(7).includes(usual[0] ?? ""));
  assert.ok(either(14).includes(longer[0] ?? ""));
  assert.deepEqual(off, []);
});

void test("a form of an application the person moved out of work moves nothing and stops nothing", async () => {
  const { readStatus, kept } = await after({}, ["archived"]);
  await readStatus();
  assert.deepEqual(await kept(), { status: "archived", noted: [], stopped: 0 });
});

void test("a status the person chose while the form was on its way stays, and its line asks", async () => {
  const chosen = ["applied", "in_progress"] as const;
  const { settled, kept, moves } = await after({}, [], chosen);
  await settled;
  assert.deepEqual(await kept(), ASKS);
  assert.deepEqual(await moves(), chosen);
});

const ASKS = { status: "in_progress", noted: ["maybeSent"], stopped: 0 };

for (const [what, end] of Object.entries({
  "whose page did not say it arrived": { outcome: "unclear" },
  "of another posting of the employer's": {
    from: ["https://apply.orchard-lane.example/jobs/1234567/apply"],
  },
  "in a frame of another posting's": {
    from: [FORM, "https://apply.orchard-lane.example/embed?job=1234567"],
  },
  "whose thanks are on another posting's page": {
    shownAt: ["https://apply.orchard-lane.example/jobs/1234567/thanks"],
  },
  "of a site the person did not confirm": { from: ["https://jobs.example.org/apply"] },
} satisfies Record<string, Partial<SendEnd>>))
  void test(`a form ${what} moves nothing, and its line asks`, async () => {
    const { settled, kept } = await after(end);
    await settled;
    assert.deepEqual(await kept(), ASKS);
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
