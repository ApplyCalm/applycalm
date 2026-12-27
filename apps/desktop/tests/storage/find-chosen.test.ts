// The one yes that starts the jobs a person chose (ARCHITECTURE §6.6). Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { addLook, keepRead, lookOf } from "@applycalm/core/job-looks";
import { endRun, startRun } from "@applycalm/core/runs";
import { addedTo } from "@applycalm/core/searches";
import { startsChosen } from "../../src/main/find-chosen.ts";
import type { StartsAs } from "../../src/main/job-start.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import type { Settings } from "../../src/shared/settings.ts";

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
const SETTINGS: Settings = { language: "en", appearance: "system" };
const CODEX = { provider: "codex", model: null } as const;
const count = (made: number) => ({ kind: "started", count: made });
const RESET = "2099-01-01T00:00:00.000Z";

async function listOn() {
  const workspace = openWorkspace(join(mkdtempSync(join(tmpdir(), "applycalm-chosen-")), "data"));
  const search = await workspace(addLook("Map jobs", []));
  await workspace(keepRead(search, { jobs: JOBS, questions: [], total: null, unlinked: 0 }));
  const { jobs } = await workspace(lookOf(search));
  const sent: string[] = [];
  const from: (number | undefined)[] = [];
  const told: number[] = [];
  const waits: (readonly [number, number])[] = [];
  const changes: Promise<void>[] = [];
  const now = { goesOn: true, agent: runAgent("", SETTINGS, undefined) };
  const chosen = startsChosen({
    workspace,
    start: async (address: string, { roleTitle = null, search: into = null, ...as }: StartsAs) => {
      sent.push(address);
      from.push(as.from);
      const job = {
        company: null,
        roleTitle,
        location: null,
        sourceUrl: address,
        status: "in_progress",
      } as const;
      const application = await workspace(addedTo(into, addApplication(job)));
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
    changed: (application) => told.push(application),
  });
  const ask = (rows: readonly number[], goOn = false) => ({
    search: String(search),
    jobs: rows.map((row) => String(jobs[row]?.id)),
    goOn,
    to: CODEX,
  });
  return { workspace, search, chosen, ask, sent, told, waits, changes, now, from };
}

void test("one yes starts each chosen job, in the list's order, in its search", async () => {
  const { workspace, search, chosen, ask, sent, told, from } = await listOn();
  assert.deepEqual(await chosen.start(ask([2, 0])), count(2));
  assert.deepEqual(sent, [at(1), at(3)]);
  // The second opens in the browser profile of the first.
  assert.deepEqual(from, [undefined, told[0]]);
  assert.equal(told.length, 2);
  const { jobs } = await workspace(lookOf(search));
  assert.deepEqual(
    jobs.map(({ application }) => application !== null),
    [true, false, true],
  );
});

void test("a yes for one AI starts nothing with another", async () => {
  const { chosen, ask, sent, now } = await listOn();
  now.agent = runAgent("", { ...SETTINGS, piModel: "anthropic/claude" }, undefined);
  assert.deepEqual(await chosen.start(ask([0, 1])), { kind: "agentChanged" });
  assert.deepEqual(sent, []);
});

void test("a yes pressed twice starts each job once", async () => {
  const { chosen, ask, sent } = await listOn();
  const counts = await Promise.all([chosen.start(ask([0, 1])), chosen.start(ask([0, 1]))]);
  assert.deepEqual(counts, [count(2), count(0)]);
  assert.deepEqual(sent, [at(1), at(2)]);
});

void test("a job goes on after a limit only by that yes, and once for each run", async () => {
  const { workspace, chosen, ask, told, waits, changes, now } = await listOn();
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
  now.goesOn = true;
  const next = await limited(goes);
  await chosen.jobChanged(goes);
  await Promise.all(changes);
  assert.deepEqual(waits, [
    [goes, run],
    [goes, next],
  ]);
});
