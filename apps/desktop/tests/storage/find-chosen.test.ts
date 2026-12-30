// The one yes that starts the jobs a person chose (ARCHITECTURE §6.6). Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { addedWith, agentChoiceOf } from "@applycalm/core/agent-choices";
import { addApplication } from "@applycalm/core/applications";
import { addCv, everyCv, listCvs } from "@applycalm/core/cvs";
import { addLook, beginRead, keepJudged, keepRead, lookOf } from "@applycalm/core/job-looks";
import { addedByYes, yesOf } from "@applycalm/core/job-yes";
import { removeCv } from "@applycalm/core/remove-cv";
import { endRun, startRun } from "@applycalm/core/runs";
import { changeSearchAgent } from "@applycalm/core/search-agents";
import { addedTo } from "@applycalm/core/searches";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { phoneAsker, Refused } from "../../src/main/asker.ts";
import { type ChosenOptions, startsChosen } from "../../src/main/find-chosen.ts";
import type { StartsAs } from "../../src/main/job-start.ts";
import { choiceOf, runAgent } from "../../src/main/run-agent.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { tempFolder } from "../temp-folder.ts";

const at = (job: number) => `https://jobs.example.com/job/${job}`;
const JOBS = [1, 2, 3].map((job) => ({
  address: at(job),
  title: `Map Editor ${job}`,
  company: "Kestrel Maps",
  place: "",
  pay: "",
  words: "Map Editor",
  wishes: {},
  facts: [],
}));
const NEW = { company: null, location: null, status: "in_progress" } as const;
const SETTINGS: Settings = { language: "en", appearance: "system" };
const CODEX = { provider: "codex", model: null } as const;
const count = (made: number) => ({ kind: "started", count: made });
const RESET = "2099-01-01T00:00:00.000Z";

/** The jobs of `search`, judged, with the two CVs of the person that fit them. */
async function judgedOn(workspace: Workspace, search: number) {
  const { jobs } = await workspace(lookOf(search));
  const blank = { language: "en", title: "", summary: "", entryIds: [] };
  const cvOf = (name: string) =>
    workspace(addCv({ ...blank, name, template: "clean-classic" as const }));
  const cvs = [await cvOf("Maps"), await cvOf("Web")] as const;
  // The second job lacks something, and its CV is the other one.
  const gap = { text: "No Rust", quote: "Map Editor" };
  const said = { verdict: "good", fits: null } as const;
  const judged = jobs.map(({ id }, row) => {
    const own = row === 1 ? { gap, cv: cvs[1] } : { gap: null, cv: cvs[0] };
    return [id, { ...said, ...own }] as const;
  });
  await workspace(keepJudged(search, new Map(judged)));
  return { jobs, cvs };
}

/** An application of the person's own with the CV `cv`. */
const namedBy = (cv: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const own = yield* addApplication({ ...NEW, roleTitle: "Editor", sourceUrl: null });
    yield* sql`UPDATE applications SET cv_id = ${cv} WHERE id = ${own}`;
  });

/** A search whose page was read in the browser profile "work". */
async function readInto(workspace: Workspace) {
  const search = await workspace(addLook("Map jobs", []));
  const page = { address: "https://jobs.example.com/list", title: "Map jobs", profile: "work" };
  await workspace(beginRead(search, page));
  const read = { jobs: JOBS, questions: [], total: null, unlinked: 0, onPage: 3, leftOnPage: 0 };
  await workspace(keepRead(search, read));
  return search;
}

/** What the person's yes to the jobs in `rows` of the list sends. */
const asksIn =
  (search: number, jobs: readonly { readonly id: number }[], cvs: readonly [number, number]) =>
  (rows: readonly number[], goOn = false) => ({
    search: String(search),
    jobs: rows.map((row) => ({
      job: String(jobs[row]?.id),
      cv: String(row === 1 ? cvs[1] : cvs[0]),
    })),
    adjust: false,
    goOn,
    to: CODEX,
  });

/** What a test changes of the world of a list. */
const nowOf = () => ({
  goesOn: true,
  agent: runAgent("", SETTINGS, undefined),
  /** Runs as each application is about to be added. */
  starting: async (): Promise<void> => undefined,
  /** Runs as each application started. */
  started: (): void => undefined,
  /** Runs as the page is told of each. */
  telling: (): void => undefined,
});

async function listOn() {
  const workspace = openWorkspace(join(tempFolder("chosen"), "data"));
  const search = await readInto(workspace);
  const { jobs, cvs } = await judgedOn(workspace, search);
  const sent: string[] = [];
  /** The browser profile and the phone each application started with. */
  const began: (readonly [string | undefined, number | undefined])[] = [];
  const told: number[] = [];
  const failures: unknown[] = [];
  const waits: (readonly [number, number])[] = [];
  const changes: Promise<void>[] = [];
  const now = nowOf();
  const options: ChosenOptions = {
    workspace,
    start: async (address: string, { roleTitle = null, search: into = null, ...as }: StartsAs) => {
      sent.push(address);
      began.push([as.profile, as.by?.phone]);
      assert.ok(as.yes);
      await now.starting();
      const adding = addedTo(into, addApplication({ ...NEW, roleTitle, sourceUrl: address }));
      const withAgent = as.chosen === undefined ? adding : addedWith(as.chosen, adding);
      const application = await workspace(addedByYes(as.yes, withAgent));
      now.started();
      return { kind: "started", application };
    },
    settings: () => SETTINGS,
    agentOf: () => now.agent,
    goOnAt: async (application, run) => {
      waits.push([application, run]);
      assert.ok(waits.length < 5, "One run is asked for again and again");
      // The watch of the limits tells of a change whatever it answers.
      told.push(application);
      changes.push(chosen.jobChanged(application));
      return now.goesOn;
    },
    changed: (application) => {
      told.push(application);
      now.telling();
    },
    failed: (error) => failures.push(error),
  };
  const chosen = startsChosen(options);
  const ask = asksIn(search, jobs, cvs);
  /** What a start of the app makes of the same workspace. */
  const reopened = () => startsChosen(options);
  return {
    workspace,
    search,
    chosen,
    ask,
    sent,
    told,
    failures,
    waits,
    changes,
    now,
    began,
    cvs,
    reopened,
  };
}

void test("one yes starts each chosen job, in the list's order, in its search", async () => {
  const { workspace, search, chosen, ask, sent, told } = await listOn();
  assert.deepEqual(await chosen.start(ask([2, 0])), count(2));
  assert.deepEqual(sent, [at(1), at(3)]);
  assert.equal(told.length, 2);
  const { jobs } = await workspace(lookOf(search));
  assert.deepEqual(
    jobs.map(({ application }) => application !== null),
    [true, false, true],
  );
});

void test("a job that got its application while the ones before it started is not started twice", async () => {
  const { workspace, chosen, ask, sent, now } = await listOn();
  let during: Promise<unknown> | undefined;
  now.started = () => {
    now.started = () => undefined;
    // They pressed Start for the last one on the page of its employer.
    during = workspace(
      addApplication({
        company: null,
        roleTitle: null,
        location: null,
        sourceUrl: at(3),
        status: "in_progress",
      }),
    );
  };
  assert.deepEqual(await chosen.start(ask([0, 2])), count(1));
  await during;
  assert.deepEqual(sent, [at(1)]);
});

void test("each yes to a list starts its jobs in the browser profile the list was read in", async () => {
  const { chosen, ask, began } = await listOn();
  await chosen.start(ask([0, 1]));
  await chosen.start(ask([2]));
  assert.deepEqual(
    began.map(([profile]) => profile),
    ["work", "work", "work"],
  );
});

void test("the yes is kept with each application, with the CV and what the list said is missing", async () => {
  const { workspace, chosen, ask, told, cvs } = await listOn();
  await chosen.start(ask([0, 1], true));
  const kept = await Promise.all(told.map((application) => workspace(yesOf(application))));
  assert.deepEqual(
    kept.map((yes) => yes && [yes.cv, yes.adjust, yes.gap, yes.goOn]),
    [
      [cvs[0], false, null, true],
      [cvs[1], false, "No Rust", true],
    ],
  );
});

void test("a yes with a CV that is gone starts nothing", async () => {
  const { workspace, chosen, ask, sent, cvs } = await listOn();
  await workspace(removeCv(cvs[1]));
  assert.deepEqual(await chosen.start(ask([0, 1])), { kind: "cvGone", count: 0 });
  assert.deepEqual(sent, []);
});

void test("a yes whose CV goes on the way says how many had started", async () => {
  // One that an application names is only marked as removed.
  for (const isNamed of [false, true]) {
    const { workspace, chosen, ask, told, now, cvs } = await listOn();
    if (isNamed) await workspace(namedBy(cvs[1]));
    const gone = Promise.withResolvers<unknown>();
    now.started = () => gone.resolve(workspace(removeCv(cvs[1])));
    assert.deepEqual(await chosen.start(ask([0, 1])), { kind: "cvGone", count: 1 });
    await gone.promise;
    assert.equal(told.length, 1);
    const has = (all: readonly { readonly id: number }[]) => all.some(({ id }) => id === cvs[1]);
    assert.deepEqual(
      [has(await workspace(everyCv)), has(await workspace(listCvs))],
      [isNamed, false],
    );
  }
});

void test("a yes that fails on the way says how many had started, and its error is heard", async () => {
  const { chosen, ask, sent, failures, now } = await listOn();
  const locked = new Error("database is locked");
  now.starting = () => (sent.length === 2 ? Promise.reject(locked) : Promise.resolve());
  assert.deepEqual(await chosen.start(ask([0, 1, 2])), { kind: "failed", count: 1 });
  assert.deepEqual(failures, [locked]);
  now.starting = () => Promise.resolve();
  assert.deepEqual(await chosen.start(ask([0, 1, 2])), count(2));
  assert.deepEqual(sent, [at(1), at(2), at(2), at(3)]);
});

void test("a job counts as started though the page could not be told of it", async () => {
  const { chosen, ask, failures, now } = await listOn();
  const gone = new Error("Object has been destroyed");
  now.telling = () => {
    throw gone;
  };
  assert.deepEqual(await chosen.start(ask([0, 1])), { kind: "failed", count: 1 });
  assert.deepEqual(failures, [gone]);
});

void test("a yes that fails before any started, or from a phone, fails as a whole", async () => {
  const { chosen, ask, sent, failures, now } = await listOn();
  const locked = new Error("database is locked");
  now.starting = () => Promise.reject(locked);
  await assert.rejects(chosen.start(ask([0, 1])), locked);
  now.starting = () => (sent.length === 3 ? Promise.reject(locked) : Promise.resolve());
  const phone = phoneAsker(() => true, 4);
  await assert.rejects(chosen.start(ask([0, 1]), phone), locked);
  assert.deepEqual(failures, []);
});

void test("a yes for one AI starts nothing with another", async () => {
  const { chosen, ask, sent, now } = await listOn();
  now.agent = runAgent("", { ...SETTINGS, piModel: "anthropic/claude" }, undefined);
  assert.deepEqual(await chosen.start(ask([0, 1])), { kind: "agentChanged", count: 0 });
  assert.deepEqual(sent, []);
});

void test("a yes whose AI changes on the way says how many had started", async () => {
  const { chosen, ask, sent, now } = await listOn();
  now.started = () => {
    now.agent = runAgent("", { ...SETTINGS, piModel: "anthropic/claude" }, undefined);
  };
  assert.deepEqual(await chosen.start(ask([0, 1])), { kind: "agentChanged", count: 1 });
  assert.deepEqual(sent, [at(1)]);
});

void test("a yes pressed twice starts each job once", async () => {
  const { chosen, ask, sent } = await listOn();
  const counts = await Promise.all([chosen.start(ask([0, 1])), chosen.start(ask([0, 1]))]);
  assert.deepEqual(counts, [count(2), count(0)]);
  assert.deepEqual(sent, [at(1), at(2)]);
});

void test("the jobs a phone chose start as that phone's, and those of the computer as nobody's", async () => {
  const { chosen, ask, began } = await listOn();
  await chosen.start(
    ask([0]),
    phoneAsker(() => true, 4),
  );
  await chosen.start(ask([1]));
  assert.deepEqual(began, [
    ["work", 4],
    ["work", undefined],
  ]);
});

void test("a phone removed in the middle of its yes starts no more, and none waits for a limit", async () => {
  const { workspace, chosen, ask, sent, told, waits, now } = await listOn();
  let allowed = true;
  now.started = () => {
    allowed = false;
  };
  const phone = phoneAsker(() => allowed, 4);
  await assert.rejects(chosen.start(ask([0, 1, 2], true), phone), Refused);
  assert.deepEqual(sent, [at(1)]);
  const [application = 0] = told;
  const run = await workspace(startRun(application, "codex"));
  await workspace(endRun(run, "failed", { kind: "ended", reason: "usageLimit", resetsAt: RESET }));
  await chosen.jobChanged(application);
  assert.deepEqual(waits, []);
  await assert.rejects(chosen.start(ask([1]), phone), Refused);
  assert.equal(sent.length, 1);
});

void test("the same yes sent again by a phone that heard no answer starts nothing twice", async () => {
  const { chosen, ask, sent } = await listOn();
  const phone = phoneAsker(() => true, 4);
  const lost = chosen.start(ask([0, 1]), phone);
  await chosen.settled();
  assert.equal(sent.length, 2);
  assert.deepEqual([await lost, await chosen.start(ask([0, 1]), phone)], [count(2), count(0)]);
});

void test("a job goes on after a limit only by that yes, and once for each run", async () => {
  const { workspace, chosen, ask, told, waits, changes, now, reopened } = await listOn();
  await chosen.start(ask([0], true));
  await chosen.start(ask([1]));
  const [goes = 0, stays = 0] = told;
  const limited = async (application: number) => {
    const run = await workspace(startRun(application, "codex"));
    await chosen.jobChanged(application);
    await workspace(
      endRun(run, "failed", { kind: "ended", reason: "usageLimit", resetsAt: RESET }),
    );
    return run;
  };
  const run = await limited(goes);
  await limited(stays);
  // A wait refused is not asked for again. The application's page has the button to go on.
  now.goesOn = false;
  await chosen.jobChanged(goes);
  await chosen.jobChanged(goes);
  await chosen.jobChanged(stays);
  await chosen.jobChanged();
  await Promise.all(changes);
  assert.deepEqual(waits, [[goes, run]]);
  // A restart asks for the run it missed, and for none it asked for before.
  now.goesOn = true;
  await reopened().resume();
  assert.equal(waits.length, 1);
  const next = await limited(goes);
  await reopened().resume();
  await Promise.all(changes);
  assert.deepEqual(waits, [
    [goes, run],
    [goes, next],
  ]);
});

void test("a job keeps the AI the yes was for, though its search gets another as it starts", async () => {
  const { workspace, search, chosen, ask, told, now } = await listOn();
  const own = choiceOf(now.agent);
  now.starting = () => workspace(changeSearchAgent(search, { cliModel: "claude/opus" }, () => own));
  assert.deepEqual(await chosen.start(ask([0])), count(1));
  assert.deepEqual(await workspace(agentChoiceOf(told[0] ?? 0)), own);
});
