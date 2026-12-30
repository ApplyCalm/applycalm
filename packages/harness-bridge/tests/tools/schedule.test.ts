// ac_schedule_task over MCP, as Codex calls it, on a real workspace folder (ARCHITECTURE §3.6): the
// agent picks a day or tells that an employer can be followed, and no word of its reaches the feed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseFollowUp } from "@applycalm/core/agent-plans";
import { endRun, runsOf, startRun } from "@applycalm/core/runs";
import type { PlanCalls } from "../../src/tools/schedule.ts";
import { fillTools, serveTools, startFitTools, type ToolServer } from "../../src/tools/server.ts";
import { call, type FillRun, store, toolNames, withRun, wordsOf } from "./fill-run.ts";

const NAME = "ac_schedule_task";
const OPEN: PlanCalls = { reminds: () => true, following: async () => "open" };

/** The fit turn's tools of the application's run, with what `plans` says of the app. */
const withPlans = (
  plans: PlanCalls | undefined,
  body: (server: ToolServer, run: FillRun) => Promise<void>,
) =>
  withRun("schedule", async (fill) => {
    const server = await startFitTools({ folder: fill.folder, run: fill.run, plans });
    try {
      await body(server, fill);
    } finally {
      await server.stop();
    }
  });

/** What the feed of the application holds of plans, without the times. */
const kept = async ({ folder, application }: FillRun) =>
  (await store(folder, runsOf(application))).flatMap(({ events }) =>
    events.flatMap((event): (number | "tip")[] => {
      if (event.kind === "followUpPlan") return [event.days];
      return event.kind === "followTip" ? ["tip"] : [];
    }),
  );

const refused = async (server: ToolServer, plan: object, words: RegExp) => {
  const answer = await call(server, NAME, plan);
  assert.equal(answer?.isError, true, JSON.stringify(plan));
  assert.match(answer?.content[0]?.text ?? "", words);
};

void test("a follow-up keeps its days alone, once a turn, and a scout one line for the application", () =>
  withPlans(OPEN, async (server, fill) => {
    const planned = await call(server, NAME, { task: "follow_up", when: 21 });
    assert.deepEqual(planned?.structuredContent, { shown: true });
    await refused(server, { task: "follow_up", when: 14 }, /planned the follow-up already/);
    const told = await call(server, NAME, { task: "scout", when: "daily" });
    assert.deepEqual(told?.structuredContent, { shown: true });
    await refused(server, { task: "scout", when: "daily" }, /told already/);
    assert.deepEqual(await kept(fill), [21, "tip"]);
  }));

// Made-up data only (AGENTS.md, rule 8).
void test("it takes no word that is not on its lists, no day out of reach and no pair that does not fit", () =>
  withPlans(OPEN, async (server, fill) => {
    for (const wrong of [
      { task: "follow_up", when: 0 },
      { task: "follow_up", when: 91 },
      { task: "follow_up", when: 2.5 },
      { task: "follow_up", when: "daily" },
      { task: "scout", when: 7 },
      { task: "scout", when: "Mona Haddad" },
      { task: "Apply at Kestrel Maps", when: 7 },
      { task: "follow_up" },
      { task: "follow_up", when: 7, note: "Mona Haddad" },
    ]) {
      const answer = await call(server, NAME, wrong);
      assert.notEqual(answer?.isError, false, JSON.stringify(wrong));
    }
    assert.deepEqual(await kept(fill), []);
    // A refused call takes none of the turn's one.
    assert.equal((await call(server, NAME, { task: "follow_up", when: 90 }))?.isError, false);
  }));

void test("it plans nothing the person turned off or undid, or that no list or run is there for", () =>
  withPlans(OPEN, async (server, fill) => {
    const { folder, run, application } = fill;
    const plan = { task: "follow_up", when: 21 };
    const scout = { task: "scout", when: "daily" };
    const asked = async (plans: PlanCalls, one: object, words: RegExp) => {
      const other = await startFitTools({ folder, run, plans });
      try {
        await refused(other, one, words);
      } finally {
        await other.stop();
      }
    };
    await asked({ ...OPEN, reminds: () => false }, plan, /turned reminders to follow up off/);
    await asked({ ...OPEN, following: async () => "none" }, scout, /no public job list/);
    await asked({ ...OPEN, following: async () => "followed" }, scout, /follows this employer/);
    assert.deepEqual(await kept(fill), []);
    await call(server, NAME, plan);
    await store(folder, chooseFollowUp(application, true));
    await refused(server, plan, /went back to their usual day/);
    await store(folder, endRun(run, "ended"));
    await refused(server, scout, /already ended/);
    const next = await store(folder, startRun(application, "codex"));
    const later = await startFitTools({ folder, run: next, plans: OPEN });
    try {
      await refused(later, plan, /went back to their usual day/);
    } finally {
      await later.stop();
    }
  }));

void test("a fill turn plans as a fit turn does", () =>
  withRun("schedule", async (fill) => {
    const { folder, application, run } = fill;
    const calls = { handedOver: () => undefined, asked: () => undefined };
    const server = await serveTools(
      fillTools({ folder, application, run, plans: OPEN }, calls, []),
    );
    try {
      const planned = await call(server, NAME, { task: "follow_up", when: 21 });
      assert.deepEqual(planned?.structuredContent, { shown: true });
      assert.deepEqual(await kept(fill), [21]);
    } finally {
      await server.stop();
    }
  }));

void test("a turn has the tool only where the app gives it what to ask", () =>
  withPlans(undefined, async (server) => {
    assert.ok(!(await toolNames(server)).includes(NAME));
  }));

void test("ac_schedule_task tells the agent when to leave it out, and that no agent starts later", () =>
  withPlans(OPEN, async (server) => {
    const words = await wordsOf(server, NAME);
    assert.match(words, /don't guess one/);
    assert.match(words, /no agent starts later/);
    assert.match(words, /count from today/);
    assert.match(words, /only they can start that/);
  }));
