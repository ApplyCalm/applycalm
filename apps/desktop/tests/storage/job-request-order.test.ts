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
import { phoneAsker } from "../../src/main/asker.ts";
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
    const phone = phoneAsker(() => allowed);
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

void test("Mark as applied that waits as its phone is removed moves nothing", () =>
  withPhone(async ({ runs, workspace, application, phone, remove }) => {
    const services = {
      runs,
      workspace,
      settings: () => ({ language: "en", appearance: "system" }) as const,
      changed: () => undefined,
      actionFailed: assert.ifError,
    };
    const other = await workspace(
      addApplication({
        company: null,
        roleTitle: null,
        location: null,
        sourceUrl: "https://jobs.example.org/2",
        status: "in_progress",
      }),
    );
    // The move of another application is still being saved, so this one waits behind it.
    const saving = Promise.withResolvers<void>();
    const before = runs.leaveWork(
      other,
      () => saving.promise,
      () => true,
    );
    const move = { application: String(application), status: "applied" } as const;
    const marked = moved(services, runs.moves, move, phone);
    remove();
    saving.resolve();
    await before;
    assert.equal(await marked, false);
    assert.equal(await workspace(statusOf(application)), "in_progress");
  }));

void test("a phone's Mark as applied moves the application, as the page's does", () =>
  withPhone(async ({ runs, workspace, application, phone }) => {
    const changed: number[] = [];
    const services = {
      runs,
      workspace,
      settings: () => ({ language: "en", appearance: "system" }) as const,
      changed: (id: number) => changed.push(id),
      actionFailed: assert.ifError,
    };
    const move = { application: String(application), status: "applied" } as const;
    assert.equal(await moved(services, runs.moves, move, phone), true);
    assert.equal(await workspace(statusOf(application)), "applied");
    assert.deepEqual(changed, [application]);
  }));
