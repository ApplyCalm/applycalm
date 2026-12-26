// The applications kept for one job, as the page shows them and the person steers them
// (docs/T3_FEATURES.md §2). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { statusOf } from "@applycalm/core/applications";
import { deleteApplication } from "@applycalm/core/delete";
import { dueTurn } from "@applycalm/core/fit";
import { familyOf } from "@applycalm/core/fork-hold";
import { askSite, endRun, runsOf, startRun } from "@applycalm/core/runs";
import { approveTailoring } from "@applycalm/core/tailor";
import { moveApplication } from "@applycalm/core/tracking";
import { Schema } from "effect";
import { answerCard } from "../../../../packages/core/tests/site-card.ts";
import { listListedApplications, recordOf } from "../../src/main/applications-view.ts";
import { familyTold } from "../../src/main/family-told.ts";
import { familyView } from "../../src/main/family-view.ts";
import { forkSteps } from "../../src/main/fork-steps.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { parseListedApplications } from "../../src/shared/applications.ts";
import { FamilySchema } from "../../src/shared/forks.ts";
import { parseRecord } from "../../src/shared/record.ts";
import { approvedFill, ORCHARD } from "./approved-fill.ts";
import { testFolder } from "./folder.ts";

const parse = Schema.decodeUnknownSync(FamilySchema);
const now = Object.assign(() => true, { unsent: () => true });
const overtaken = Object.assign(() => false, { unsent: () => true });

/** An application whose CV is approved, and its fork, with what the main process told and started. */
async function forked(name: string) {
  const folder = testFolder(name);
  const workspace = openWorkspace(folder);
  const first = await approvedFill(workspace, folder, [ORCHARD]);
  const told: number[] = [];
  const started: number[] = [];
  const busy = new Set<number>();
  const steps = forkSteps(
    {
      workspace,
      copies: (copying) => workspace(copying),
      changed: (id) => void told.push(id),
      files: { folder },
      runs: { goingOn: (id) => busy.has(id), working: () => false, stillCurrent: () => now },
    },
    (id) => void started.push(id),
  );
  const made = Number(await steps.fork(String(first)));
  const family = async (id: number) =>
    parse(await workspace(familyView(id, (one) => busy.has(one))));
  const approve = async () => {
    const domain = new URL(ORCHARD).hostname;
    await workspace(answerCard(made, { domain, confirmed: true }));
    await workspace(approveTailoring(made, [], "resume.pdf"));
  };
  return { folder, workspace, first, made, told, started, busy, steps, family, approve };
}

void test("a fork and the application it came from are shown to belong together", async () => {
  const { folder, workspace, first, made, told, family } = await forked("forks-shown");
  assert.deepEqual(told, [first, made]);
  const own = { company: "Orchard Lane", cv: "Support", sent: null };
  const [addedFirst = "", addedMade = ""] = await Promise.all(
    [first, made].map(async (id) => (await workspace(recordOf(folder, id))).savedAt),
  );
  const members = [
    {
      id: String(first),
      name: "Support Engineer",
      status: "inProgress",
      cameFrom: null,
      addedAt: addedFirst,
      ...own,
    },
    {
      id: String(made),
      name: "Support Engineer (2)",
      status: "needsYou",
      cameFrom: String(first),
      addedAt: addedMade,
      fork: true as const,
      ...own,
    },
  ];
  assert.deepEqual(await family(first), { members, fork: false });
  assert.deepEqual(await family(made), {
    members,
    fork: true,
    bringBack: { to: String(first) },
    chooseAnother: true,
  });
  const rows = parseListedApplications(await workspace(listListedApplications));
  assert.deepEqual(
    rows.map(({ id, forkable, family: of, cameFrom }) => [id, forkable, of, cameFrom]).toReversed(),
    [
      [String(first), true, String(first), undefined],
      [String(made), true, String(first), String(first)],
    ],
  );
  const record = parseRecord(await workspace(recordOf(folder, first)));
  assert.deepEqual(record.family, { members, fork: false });
});

void test("a copy is listed as one, also once the application it came from is deleted", async () => {
  const { folder, workspace, first, made } = await forked("forks-marked");
  const copies = async () =>
    parseListedApplications(await workspace(listListedApplications)).flatMap(({ id, fork }) =>
      fork === undefined ? [] : [id],
    );
  assert.deepEqual(await copies(), [String(made)]);
  await workspace(deleteApplication(folder, first, testFolder("forks-marked-aside")));
  assert.deepEqual(await copies(), [String(made)]);
});

void test("the form of a fork is asked for once nothing else waits, and starts its turn", async () => {
  const { workspace, made, started, busy, steps, family, approve } = await forked("forks-form");
  assert.equal((await family(made)).notice, undefined);
  await approve();
  const { notice } = await family(made);
  assert.ok(notice);
  assert.deepEqual([notice.sent, notice.form], [[], true]);
  busy.add(made);
  assert.equal((await family(made)).notice, undefined);
  busy.clear();
  await steps.goOnPast({ application: String(made), key: "[]" }, now);
  assert.deepEqual(started, []);
  await steps.goOnPast({ application: String(made), key: notice.key }, now);
  assert.deepEqual(started, [made]);
  assert.equal((await family(made)).notice, undefined);
  assert.equal(await workspace(statusOf(made)), "in_progress");
});

void test("a yes to the notice that a later press overtook starts nothing, and its turn stays due", async () => {
  const { workspace, made, started, steps, family, approve } = await forked("forks-late");
  await approve();
  const { notice } = await family(made);
  await steps.goOnPast({ application: String(made), key: notice?.key ?? "" }, overtaken);
  assert.deepEqual(started, []);
  assert.equal(await workspace(dueTurn(made)), "fill");
});

void test("each of the others says that one was sent, until its person goes on", async () => {
  const { workspace, first, made, steps, family } = await forked("forks-sent");
  await workspace(moveApplication(made, "applied"));
  const { notice, members } = await family(first);
  assert.deepEqual(notice?.sent, [{ id: String(made), state: "sent" }]);
  assert.deepEqual(
    members.map(({ sent }) => sent),
    [null, "sent"],
  );
  // The one that was sent says nothing of itself.
  assert.equal((await family(made)).notice, undefined);
  await steps.goOnPast({ application: String(first), key: notice?.key ?? "" }, now);
  assert.equal((await family(first)).notice, undefined);
});

void test("the CV goes back to the application the fork came from, and can be given up there", async () => {
  const { workspace, first, made, told, started, steps, family } = await forked("forks-back");
  told.length = 0;
  assert.equal(await steps.bringBack(String(made)), String(first));
  assert.deepEqual(
    told.toSorted((a, b) => a - b),
    [first, made],
  );
  assert.deepEqual((await family(first)).brought, { from: String(made) });
  assert.deepEqual(started, []);
  await steps.keepOwn(String(first), now);
  assert.equal((await family(first)).brought, undefined);
  // Its own CV was approved and no turn began since, so the form comes next. A second press finds
  // nothing to give up, and fails no louder than that.
  await steps.keepOwn(String(first), now);
  assert.deepEqual(started, [first]);
  assert.equal(await workspace(statusOf(first)), "in_progress");
});

void test("no CV goes back while a turn of that application is about to start", async () => {
  const { workspace, first, made, busy, steps, family } = await forked("forks-busy");
  busy.add(first);
  assert.deepEqual((await family(made)).bringBack, { to: String(first), refused: "working" });
  const before = await workspace(runsOf(first));
  assert.equal(await steps.bringBack(String(made)), null);
  assert.deepEqual(await workspace(runsOf(first)), before);
});

void test("another CV can be chosen for a fork once, and not while its agent goes on", async () => {
  const { workspace, made, busy, steps, family } = await forked("forks-another");
  const kinds = async () =>
    (await workspace(runsOf(made))).flatMap(({ events }) => events.map(({ kind }) => kind));
  const before = await kinds();
  busy.add(made);
  await steps.chooseAnother(String(made));
  assert.deepEqual(await kinds(), before);
  busy.clear();
  await steps.chooseAnother(String(made));
  await steps.chooseAnother(String(made));
  assert.deepEqual(await kinds(), [...before, "fit"]);
  assert.equal((await family(made)).chooseAnother, undefined);
});

/**
 * Who hears of a change in the family, with a workspace whose next `broken` reads fail and a page
 * that cannot be told the next `deaf` times.
 */
async function familyHears(name: string) {
  const { workspace, first, made } = await forked(name);
  const state = {
    broken: 0,
    deaf: 0,
    /** What the next read that goes well waits for before it answers. */
    held: undefined as Promise<void> | undefined,
    heard: [] as number[],
    failures: [] as unknown[],
    waiting: [] as (() => Promise<void>)[],
  };
  const busy: Workspace = (effect) => {
    if (state.broken === 0) {
      const { held } = state;
      state.held = undefined;
      return workspace(effect).then((read) => (held ?? Promise.resolve()).then(() => read));
    }
    state.broken -= 1;
    return Promise.reject(new Error("The workspace is busy"));
  };
  const tell = (id: number) => {
    if (state.deaf > 0) {
      state.deaf -= 1;
      throw new Error("The page cannot be told");
    }
    state.heard.push(id);
  };
  const told = familyTold(busy, tell, {
    failed: (error) => state.failures.push(error),
    later: (then) => state.waiting.push(then),
  });
  /** The moment a failed read waits has passed. */
  const again = () => Promise.all(state.waiting.splice(0).map((then) => then()));
  return { workspace, first, made, state, told, again };
}

void test("a workspace that is busy for a moment tells nothing, and the others hear a moment later", async () => {
  const { made, first, state, told, again } = await familyHears("forks-busy");
  state.broken = 2;
  await told.changed(first);
  await told.changed(first);
  assert.deepEqual([state.heard, state.failures, state.waiting.length], [[], [], 1]);
  await again();
  assert.deepEqual([state.heard, state.failures], [[made], []]);
});

void test("a family that cannot be read is told of once, however many changes come meanwhile", async () => {
  const { made, first, state, told, again } = await familyHears("forks-broken");
  state.broken = 4;
  await Promise.all([told.changed(first), told.changed(first), told.changed(first)]);
  assert.deepEqual(state.failures, []);
  await again();
  assert.deepEqual([state.failures.length, state.waiting.length], [1, 0]);
  await told.changed(first);
  assert.deepEqual([state.heard, state.failures.length], [[made], 1]);
});

void test("a page that could not be told hears of the change a moment later", async () => {
  const { made, first, state, told, again } = await familyHears("forks-deaf");
  state.deaf = 1;
  await told.changed(first);
  assert.deepEqual([state.heard, state.failures, state.waiting.length], [[], [], 1]);
  await again();
  assert.deepEqual([state.heard, state.failures], [[made], []]);
});

void test("a page that still cannot be told is one error, and hears of it at the next change", async () => {
  const { made, first, state, told, again } = await familyHears("forks-deaf-long");
  state.deaf = 2;
  await told.changed(first);
  await again();
  assert.deepEqual([state.heard, state.failures.length], [[], 1]);
  await told.changed(first);
  assert.deepEqual([state.heard, state.failures.length], [[made], 1]);
});

void test("a page that missed a change hears of it, also once the change is taken back", async () => {
  const { workspace, made, first, state, told } = await familyHears("forks-deaf-back");
  const before = await workspace(statusOf(first));
  await told.changed(first);
  await workspace(moveApplication(first, "applied"));
  state.deaf = 1;
  await told.changed(first);
  await workspace(moveApplication(first, before));
  await told.changed(first);
  assert.deepEqual([state.heard, state.failures], [[made, made], []]);
});

void test("a look that went well ends the wait of the one that failed before it", async () => {
  const { made, first, state, told, again } = await familyHears("forks-recovered");
  state.broken = 1;
  await told.changed(first);
  await told.changed(first);
  assert.deepEqual([state.heard, state.waiting.length], [[made], 1]);
  // A new failure before that moment gets a moment of its own.
  const [old] = state.waiting.splice(0);
  state.broken = 1;
  await told.changed(first);
  state.broken = 1;
  await old?.();
  assert.deepEqual([state.failures, state.broken, state.waiting.length], [[], 1, 1]);
  await again();
  assert.deepEqual([state.failures.length, state.waiting.length], [1, 0]);
});

void test("an older look that ends late does not end the wait of a newer one that failed", async () => {
  const { workspace, made, first, state, told, again } = await familyHears("forks-late");
  const { promise, resolve } = Promise.withResolvers<void>();
  state.held = promise;
  const older = told.changed(first);
  await workspace(moveApplication(first, "applied"));
  state.broken = 1;
  await told.changed(first);
  resolve();
  await older;
  assert.deepEqual([state.heard, state.failures, state.waiting.length], [[made], [], 1]);
  await again();
  assert.deepEqual([state.heard, state.failures], [[made, made], []]);
});

void test("the others hear of a change that shows in them, once", async () => {
  const { workspace, first, made, state, told } = await familyHears("forks-told");
  const { heard } = state;
  await told.changed(first);
  await told.changed(made);
  assert.deepEqual(heard, [made]);
  await workspace(moveApplication(made, "applied"));
  await told.changed(made);
  assert.deepEqual(heard, [made, first]);
  // A run of its own shows nowhere else.
  const run = await workspace(startRun(first, "codex"));
  await workspace(askSite(run, "apply.orchard-lane.example"));
  await workspace(endRun(run, "ended"));
  heard.length = 0;
  await told.changed(first);
  const statuses = (await workspace(familyOf(first))).map(({ status }) => status);
  assert.deepEqual([statuses, heard], [["needs_you", "applied"], [made]]);
});
