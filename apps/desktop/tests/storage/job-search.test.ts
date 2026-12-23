// What a search turn that ended well keeps (ARCHITECTURE §5, step 2): the page it found as the
// application's link and a step of its run, or the reason its run ends with no page.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication, listApplications } from "@applycalm/core/applications";
import { runsOf, startRun } from "@applycalm/core/runs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { Effect, Schema } from "effect";
import { SearchLinkSchema } from "../../src/shared/job.ts";
import { searchAddress, searchScope, searchWork } from "../../src/main/job-search.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const WORDS = "Orchard Lane, support engineer";
const POSTING = "https://orchard-lane.example/careers/support-engineer";
const BOARD = "https://jobs.example.com/orchard-lane/support";
const words = () => Promise.resolve(WORDS);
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
  const scope = searchScope(next, application, words);
  const run = await workspace(startRun(application, "codex"));
  const kept = async () => {
    const [stored] = await workspace(listApplications);
    const events = (await workspace(runsOf(application))).flatMap((each) => each.events);
    return { link: stored?.sourceUrl, steps: events.filter((event) => event.kind === "step") };
  };
  // A later search of the same application, as a Try again pressed while the first one ends.
  const again = async () => ({
    scope: searchScope(next, application, words),
    run: await workspace(startRun(application, "codex")),
  });
  return { scope, run, kept, changed, again };
}

void test("the found step keeps only distinct web addresses from search results, in order", async () => {
  const { scope, run, kept } = await searching("sources");
  await scope.search.found([BOARD, "file:///example", "not a URL", "https://name@jobs.example/"]);
  await scope.search.found([BOARD, POSTING, "https://jobs.example/" + "x".repeat(2000)]);
  await scope.search.said("Other answer");
  await scope.search.said(POSTING);
  assert.equal(await scope.search.settle(run), undefined);
  const { steps } = await kept();
  const [found] = steps;
  assert.ok(found);
  assert.deepEqual(found, {
    at: found.at,
    kind: "step",
    step: "foundJob",
    detail: "orchard-lane.example/careers/support-engineer",
    links: [BOARD, POSTING],
  });
});

void test("an Arabic result stays clickable when its escaped address exceeds the input limit", async () => {
  const { scope, run, kept } = await searching("arabic-source");
  const address = "https://jobs.example/" + "ع".repeat(330);
  const href = new URL(address).href;
  await scope.search.found([address, address]);
  await scope.search.said(address);
  assert.equal(await scope.search.settle(run), undefined);
  const { link, steps } = await kept();
  assert.equal(link, href);
  assert.deepEqual(steps[0]?.links, [href]);
  const ask = Schema.decodeUnknownSync(SearchLinkSchema)({ application: "1", link: href });
  assert.equal(searchAddress(ask.link)?.href, href);
});

void test("the turn is told the person's words, and nothing else of theirs", async () => {
  const { scope } = await searching("told");
  const { task = "" } = (await scope.search.turn()) ?? {};
  const data: unknown = JSON.parse(task.slice(task.lastIndexOf("\n") + 1));
  assert.deepEqual(data, { words: WORDS });
});

void test("a search says when its agent gets the task, and one that fails before that never does", async () => {
  const { scope, run } = await searching("started");
  const heard: string[] = [];
  const work = await searchWork({ ...scope, cwd: folder, run });
  await Effect.runPromise(work(fakeHarness([]), () => heard.push("got the task")));
  assert.deepEqual(heard, ["got the task"]);
  const failing = fakeHarness([], { fails: new Error("no harness") });
  await assert.rejects(Effect.runPromise(work(failing, () => heard.push("failed"))));
  assert.deepEqual(heard, ["got the task"]);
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

void test("a search of an application that has a link by then answers that link, and adds no step", async () => {
  const { scope, run, kept, again } = await searching("twice");
  await scope.search.found([POSTING]);
  await scope.search.said(POSTING);
  assert.equal(await scope.search.settle(run), undefined);
  const later = await again();
  await later.scope.search.found([BOARD]);
  await later.scope.search.said(BOARD);
  assert.equal(await later.scope.search.settle(later.run), undefined);
  const { link, steps } = await kept();
  assert.equal(link, POSTING);
  assert.equal(steps.length, 1);
  // The turn that follows reads the application's link, not the page this search named.
  assert.equal(later.scope.search.link(), POSTING);
});
