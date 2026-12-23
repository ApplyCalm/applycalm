// The requests on an application that wait their turn, once the phone that made one may do nothing
// more. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication, statusOf } from "@applycalm/core/applications";
import { runsOf } from "@applycalm/core/runs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import { serveTools } from "@applycalm/harness-bridge/tools/server";
import { Layer } from "effect";
import { type Asker, phoneAsker } from "../../src/main/asker.ts";
import { askedBy } from "../../src/main/fill-control.ts";
import { moved, requestOrder } from "../../src/main/job-request-order.ts";
import { jobRuns } from "../../src/main/job-run.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { inWorkspace, setup } from "./job-run-setup.ts";

const tools = () => serveTools(Layer.empty);
const GONE = /not allowed any more/;

/** The runs of one application at work, and a phone the test can remove. */
const withPhone = (
  body: (given: {
    readonly runs: ReturnType<typeof jobRuns>;
    readonly workspace: Workspace;
    readonly application: number;
    readonly phone: ReturnType<typeof phoneAsker>;
    readonly remove: () => void;
  }) => Promise<void>,
) =>
  inWorkspace(async (workspace, folder) => {
    const { options, application } = await setup(workspace, folder, () => fakeHarness([]));
    let allowed = true;
    const phone = phoneAsker(() => allowed, 1);
    const remove = () => {
      allowed = false;
    };
    await body({ runs: jobRuns(options), workspace, application, phone, remove });
  });

void test("a removed phone's request that waits does nothing, and the page's own goes on", () =>
  withPhone(async ({ runs, application, phone, remove }) => {
    const { ordered } = requestOrder(runs, runs.moves);
    const reading = Promise.withResolvers<void>();
    const did: string[] = [];
    const step = (name: string) => async () => {
      did.push(name);
    };
    const id = String(application);
    const before = ordered(id, () => reading.promise);
    const phones = ordered(id, step("the phone's"), phone);
    const pages = ordered(id, step("the page's"));
    remove();
    reading.resolve();
    await assert.rejects(phones, GONE);
    await Promise.all([before, pages]);
    assert.deepEqual(did, ["the page's"]);
  }));

void test("a request the phone made in time starts no turn once the phone is removed", () =>
  withPhone(async ({ runs, application, phone, remove }) => {
    const { ordered } = requestOrder(runs, runs.moves);
    await ordered(
      String(application),
      async (current) => {
        assert.equal(current(), true);
        remove();
        assert.equal(current(), false);
      },
      phone,
    );
  }));

void test("no turn starts for a phone removed since, and one starts for a phone that is allowed", () =>
  withPhone(async ({ runs, workspace, application, phone, remove }) => {
    const link = "https://orchard-lane.example/jobs/1";
    const turn = jobTurn(link, { messages: [], newMessages: [], appLanguage: "en" });
    const scope = { application, link, turn, tools, allowed: phone.still };
    const begun = async () => (await workspace(runsOf(application))).length;
    await runs.turnThenFit(scope);
    assert.equal(await begun(), 1);
    // Their request was taken in time, and the turn waits to start as they are removed.
    const current = askedBy(phone, runs.stillCurrent(application));
    const looks = runs.turnThenFit(scope);
    const goes = runs.goOn(application, link, undefined, current);
    const goesOn = runs.goOnUnlessAtWork(application, link, current);
    remove();
    await Promise.all([looks, goes, goesOn]);
    assert.equal(await begun(), 1);
  }));

/** What a move needs, and the applications the page is told of. */
function movesOf(runs: ReturnType<typeof jobRuns>, workspace: Workspace) {
  const changed: number[] = [];
  const services = {
    runs,
    workspace,
    settings: () => ({ language: "en", appearance: "system" }) as const,
    changed: (id: number) => changed.push(id),
    actionFailed: assert.ifError,
  };
  const move = (application: number, status: "applied" | "interview", by?: Asker) =>
    moved(services, runs.moves, { application: String(application), status }, by);
  return { move, changed };
}

/** Makes every later move wait, behind one of another application that is still being saved. */
async function moveInTheWay(runs: ReturnType<typeof jobRuns>, workspace: Workspace) {
  const other = await workspace(
    addApplication({
      company: null,
      roleTitle: null,
      location: null,
      sourceUrl: "https://jobs.example.org/2",
      status: "in_progress",
    }),
  );
  const saving = Promise.withResolvers<void>();
  const before = runs.leaveWork(
    other,
    () => saving.promise,
    () => true,
  );
  return async () => {
    saving.resolve();
    await before;
  };
}

void test("Mark as applied that waits as its phone is removed moves nothing", () =>
  withPhone(async ({ runs, workspace, application, phone, remove }) => {
    const { move } = movesOf(runs, workspace);
    const letGo = await moveInTheWay(runs, workspace);
    const marked = move(application, "applied", phone);
    remove();
    await letGo();
    assert.equal(await marked, false);
    assert.equal(await workspace(statusOf(application)), "in_progress");
  }));

void test("what the person did on the computer stands when a later Mark as applied is dropped", () =>
  withPhone(async ({ runs, workspace, application, phone, remove }) => {
    const { move } = movesOf(runs, workspace);
    const { ordered } = requestOrder(runs, runs.moves);
    const letGo = await moveInTheWay(runs, workspace);
    const reading = Promise.withResolvers<void>();
    const step = ordered(String(application), async (current) => {
      await reading.promise;
      return current();
    });
    const marked = move(application, "applied", phone);
    remove();
    reading.resolve();
    assert.equal(await step, true);
    await letGo();
    assert.equal(await marked, false);
  }));

void test("a status chosen on the computer stands when a later Mark as applied is dropped", () =>
  withPhone(async ({ runs, workspace, application, phone, remove }) => {
    const { move } = movesOf(runs, workspace);
    const letGo = await moveInTheWay(runs, workspace);
    const chosen = move(application, "interview");
    const marked = move(application, "applied", phone);
    remove();
    await letGo();
    assert.deepEqual(await Promise.all([chosen, marked]), [true, false]);
    assert.equal(await workspace(statusOf(application)), "interview");
  }));

void test("a status chosen on the computer after a phone's Mark as applied wins", () =>
  withPhone(async ({ runs, workspace, application, phone }) => {
    const { move } = movesOf(runs, workspace);
    const letGo = await moveInTheWay(runs, workspace);
    const marked = move(application, "applied", phone);
    const chosen = move(application, "interview");
    await letGo();
    assert.deepEqual(await Promise.all([marked, chosen]), [false, true]);
    assert.equal(await workspace(statusOf(application)), "interview");
  }));

void test("a phone's Mark as applied moves the application, as the page's does", () =>
  withPhone(async ({ runs, workspace, application, phone }) => {
    const { move, changed } = movesOf(runs, workspace);
    const { ordered } = requestOrder(runs, runs.moves);
    const reading = Promise.withResolvers<void>();
    const step = ordered(String(application), async (current) => {
      await reading.promise;
      return current();
    });
    assert.equal(await move(application, "applied", phone), true);
    assert.equal(await workspace(statusOf(application)), "applied");
    assert.deepEqual(changed, [application]);
    // A step that waited belongs to the work the application left.
    reading.resolve();
    assert.equal(await step, false);
  }));
