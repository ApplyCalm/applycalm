// What a search turn that ended well keeps (ARCHITECTURE §5, step 2): the page it found as the
// application's link and a step of its run, or the reason its run ends with no page.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication, listApplications } from "@applycalm/core/applications";
import { runsOf, startRun } from "@applycalm/core/runs";
import { searchScope } from "../../src/main/job-search.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const WORDS = "Orchard Lane, support engineer";
const POSTING = "https://orchard-lane.example/careers/support-engineer";
const BOARD = "https://jobs.example.com/orchard-lane/support";
const folder = testFolder("job-search");

/** A search turn at work on a new application named by WORDS, with what the page was told. */
async function searching(name: string) {
  const workspace = openWorkspace(join(folder, name));
  const application = await workspace(
    addApplication({
      company: null,
      roleTitle: null,
      location: null,
      sourceUrl: null,
      status: "in_progress",
    }),
  );
  const changed: number[] = [];
  const next = { workspace, changed: (id: number) => changed.push(id) };
  const scope = searchScope(next, application, WORDS);
  const run = await workspace(startRun(application, "codex"));
  const kept = async () => {
    const [stored] = await workspace(listApplications);
    const events = (await workspace(runsOf(application))).flatMap((each) => each.events);
    return { link: stored?.sourceUrl, steps: events.filter((event) => event.kind === "step") };
  };
  return { scope, run, kept, changed };
}

void test("the turn is told the person's words, and nothing else of theirs", async () => {
  const { scope } = await searching("told");
  const data: unknown = JSON.parse(scope.turn.task.slice(scope.turn.task.lastIndexOf("\n") + 1));
  assert.deepEqual(data, { words: WORDS });
});

void test("an answer one of the turn's searches listed becomes the link, and a step of the run", async () => {
  const { scope, run, kept, changed } = await searching("found");
  await scope.search.found([BOARD]);
  await scope.search.found([POSTING]);
  // Only the last words count: Codex hands on each answer the agent gives.
  await scope.search.said("NONE");
  await scope.search.said(POSTING);
  assert.equal(await scope.search.settle(run), undefined);
  const { link, steps } = await kept();
  assert.equal(link, POSTING);
  assert.deepEqual(
    steps.map((step) => step.kind === "step" && [step.step, step.detail]),
    [["foundJob", "orchard-lane.example/careers/support-engineer"]],
  );
  assert.equal(scope.search.link(), POSTING);
  assert.ok(changed.length > 0);
});

void test("an answer no search listed keeps no link, and the run ends saying no page was found", async () => {
  const { scope, run, kept } = await searching("unlisted");
  await scope.search.found([BOARD]);
  await scope.search.said(POSTING);
  assert.deepEqual(await scope.search.settle(run), { kind: "ended", reason: "noPage" });
  assert.deepEqual(await kept(), { link: null, steps: [] });
  assert.equal(scope.search.link(), undefined);
});

void test("a turn whose searches listed nothing ends saying that, with no link", async () => {
  const { scope, run, kept } = await searching("nothing");
  await scope.search.said(POSTING);
  assert.deepEqual(await scope.search.settle(run), { kind: "ended", reason: "noResults" });
  assert.deepEqual(await kept(), { link: null, steps: [] });
});
