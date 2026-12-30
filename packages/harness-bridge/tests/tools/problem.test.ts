// ac_problem_report over MCP, as Codex calls it, on a real workspace folder (ARCHITECTURE §3.6): the
// agent picks from fixed lists, and no word it gives reaches the feed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { endRun, runsOf, startRun } from "@applycalm/core/runs";
import { PROBLEMS_PER_TURN } from "@applycalm/core/note-problem";
import { ProblemTool } from "@applycalm/core/tool-problem";
import {
  browserTools,
  fillTools,
  serveTools,
  startFitTools,
  type ToolServer,
  workspaceTools,
} from "../../src/tools/server.ts";
import { call, type FillRun, store, toolNames, withRun, wordsOf } from "./fill-run.ts";

const NAME = "ac_problem_report";
const withFill = (body: (run: FillRun) => Promise<void>) => withRun("problem", body);
const FAILED = { tool: "ac_browser_act", problem: "failed" };

/** What the feed of `application` holds of problems, without the times. */
const told = async ({ folder, application }: Pick<FillRun, "folder" | "application">) =>
  (await store(folder, runsOf(application))).flatMap(({ id, events }) =>
    events.flatMap((event) =>
      event.kind === "toolProblem" ? [[id, event.tool, event.problem]] : [],
    ),
  );

void test("ac_problem_report keeps the two choices in the feed and nothing else, and lets the agent go on", () =>
  withFill(async (fill) => {
    const result = await call(fill.server, NAME, FAILED);
    assert.equal(result?.isError, false);
    assert.deepEqual(result?.structuredContent, { shown: true });
    const [event, ...more] = (await store(fill.folder, runsOf(fill.application))).flatMap(
      ({ events }) => events,
    );
    assert.deepEqual(more, []);
    assert.deepEqual(Object.keys(event ?? {}).toSorted(), ["at", "kind", "problem", "tool"]);
    assert.deepEqual(await told(fill), [[fill.run, "ac_browser_act", "failed"]]);
  }));

// Made-up data only (AGENTS.md, rule 8).
void test("ac_problem_report takes no word that is not on its lists, nor one given beside them", () =>
  withFill(async (fill) => {
    for (const wrong of [
      { ...FAILED, tool: "Mona Haddad at Kestrel Maps" },
      { ...FAILED, problem: "The form of Kestrel Maps would not take mona@example.com" },
      { tool: "ac_browser_act" },
      {},
      { ...FAILED, message: "Mona Haddad", at: "Kestrel Maps" },
    ]) {
      const refused = await call(fill.server, NAME, wrong);
      assert.notEqual(refused?.isError, false, JSON.stringify(wrong));
    }
    assert.deepEqual(await told(fill), []);
    // A refused call takes none of the turn's three, and the same problem can still be told.
    assert.equal((await call(fill.server, NAME, FAILED))?.isError, false);
    const saved = JSON.stringify(await store(fill.folder, runsOf(fill.application)));
    assert.doesNotMatch(saved, /Mona|Kestrel/);
  }));

void test("an application takes each problem once, a turn three, and an ended run none", () =>
  withFill(async (fill) => {
    const { server, folder, application, run } = fill;
    const isError = async (problem: object, on: ToolServer = server) =>
      (await call(on, NAME, problem))?.isError;
    assert.equal(await isError(FAILED), false);
    const again = await call(server, NAME, FAILED);
    assert.equal(again?.isError, true);
    assert.match(again?.content[0]?.text ?? "", /already/);
    assert.equal(await isError({ ...FAILED, problem: "unclear" }), false);
    assert.equal(await isError({ tool: "other", problem: "cannot" }), false);
    assert.equal(await isError({ tool: "other", problem: "failed" }), true);
    assert.equal((await told(fill)).length, PROBLEMS_PER_TURN);
    await store(folder, endRun(run, "ended"));
    assert.equal(await isError({ tool: "other", problem: "unclear" }), true);
    // A later turn has its own three, and still not one the feed has.
    const next = await store(folder, startRun(application, "codex"));
    const later = await startFitTools({ folder, run: next });
    try {
      assert.equal(await isError(FAILED, later), true);
      assert.equal(await isError({ tool: "other", problem: "failed" }, later), false);
    } finally {
      await later.stop();
    }
  }));

const unused = () => Promise.reject(new Error("Nothing is called in this test."));
const nothing = () => undefined;
const BROWSER = { snapshot: unused, navigate: unused, act: unused, handsOver: false };
const THREADS = {
  application: 1,
  allowed: async () => false,
  looked: () => false,
  propose: unused,
  queue: unused,
  copy: unused,
  wait: unused,
};

// A tool a turn gets later must not be one its agent cannot name in a report.
void test("the first, the fit and the fill turn have the tool, and it can name each of their other tools", () =>
  withFill(async ({ folder, application, run }) => {
    const scope = { folder, application, run };
    const plans = { reminds: () => true, following: unused };
    const looks = { ...scope, threads: THREADS, plans };
    const calls = { handedOver: nothing, asked: nothing };
    const names = new Set<string>();
    for (const start of [
      () => serveTools(workspaceTools(scope)),
      () => startFitTools(looks, nothing, { delegate: unused, status: unused }),
      () => serveTools(fillTools(looks, calls, [])),
    ]) {
      const server = await start();
      try {
        const own = await toolNames(server);
        assert.ok(own.includes(NAME));
        for (const name of own) names.add(name);
      } finally {
        await server.stop();
      }
    }
    const browser = await serveTools(browserTools(BROWSER));
    try {
      for (const name of await toolNames(browser)) names.add(name);
    } finally {
      await browser.stop();
    }
    names.delete(NAME);
    assert.deepEqual([...names, "other"].toSorted(), [...ProblemTool.literals].toSorted());
  }));

void test("ac_problem_report tells the agent that nothing is sent and that it writes no words", () =>
  withFill(async ({ server }) => {
    const words = await wordsOf(server, NAME);
    assert.match(words, /Nothing is sent by this call/);
    assert.match(words, /write nothing/);
    assert.match(words, /A refusal that says what to do instead is no problem/);
  }));
