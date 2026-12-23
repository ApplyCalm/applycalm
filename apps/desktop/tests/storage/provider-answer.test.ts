// The person's yes to the question about their Codex's provider, on real runs with a scripted agent.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Layer, Schema } from "effect";
import { addApplication } from "@applycalm/core/applications";
import { askSite, endRun, proposeRoute, runsOf, startRun } from "@applycalm/core/runs";
import { ProviderNotConfirmed } from "@applycalm/harness-bridge/codex/lockdown";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { serveTools } from "@applycalm/harness-bridge/tools/server";
import type { ConfirmedProvider } from "../../src/main/cv-import-run.ts";
import { goOn } from "../../src/main/job-next.ts";
import { readerManager } from "../../src/main/job-readers.ts";
import { type Current, type JobRunOptions, nextTurnsOf } from "../../src/main/job-run.ts";
import { sharedRuns } from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { answerProvider, yesTo } from "../../src/main/provider-answer.ts";
import { type ProviderAsk, runAgent } from "../../src/main/run-agent.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { answerCard } from "../../../../packages/core/tests/site-card.ts";
import { testFolder } from "./folder.ts";
import { ownCodexOnly } from "./targets.ts";

// Made-up data only (AGENTS.md, rule 8).
const LINK = "https://kestrel-jobs.example/jobs/12";
const SETTINGS: Settings = { language: "en", appearance: "light" };
/** A provider ApplyCalm cannot tell the address of, so it asks before every run. */
const BEDROCK: ConfirmedProvider = {
  name: "corp",
  address: null,
  service: "Amazon Bedrock",
  hash: "made-up",
};
const told = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      handedBack: Schema.optionalKey(Schema.Boolean),
      refused: Schema.optionalKey(Schema.String),
    }),
  ),
);
const noTab = () => assert.fail("No turn here opens the tab");

/** Runs whose turns ask about BEDROCK until a yes, and what each turn with one was told. */
function askingRuns(launched: () => void) {
  const folder = testFolder("provider-answer");
  mkdirSync(join(folder, "runs"));
  const workspace = openWorkspace(folder);
  const tasks: ReturnType<typeof told>[] = [];
  const agent = runAgent(folder, SETTINGS, undefined);
  const options: JobRunOptions = {
    folder,
    workspace,
    runs: join(folder, "runs"),
    harness: (confirmed) => {
      launched();
      if (confirmed === undefined)
        return fakeHarness([], { fails: new ProviderNotConfirmed(BEDROCK) });
      return fakeHarness([], {}, async (task) => {
        tasks.push(told(task.slice(task.lastIndexOf("\n") + 1)));
      });
    },
    targets: ownCodexOnly,
    agentOf: () => agent,
    tab: noTab,
    takeFailed: noTab,
    cleanupFailed: noTab,
    changed: () => undefined,
    playbooks: [],
    heldForms: () => new Set(),
    appLanguage: () => "en",
  };
  return { agent, options, tasks, workspace };
}

/** An application on such runs, its turns and its presses. */
async function asking(launched: () => void = () => undefined) {
  const { agent, options, tasks, workspace } = askingRuns(launched);
  const untitled = { company: null, roleTitle: null, location: null, sourceUrl: LINK };
  const id = await workspace(addApplication({ ...untitled, status: "in_progress" }));
  const runs = sharedRuns(options, readerManager(options.tab, options.changed));
  const { next, retry, stillCurrent } = nextTurnsOf(runs, oneAtATime());
  // The turn a yes starts, which goes on after the press is answered.
  const started = Promise.withResolvers<Promise<unknown>>();
  // The real turns, with no tab.
  const turns = (current?: Current) => {
    const { runTurn, ...rest } = current ? retry(current) : next;
    return {
      ...rest,
      runTurn: (scope: Parameters<typeof runTurn>[0]) => {
        const turn = runTurn({ ...scope, tools: () => serveTools(Layer.empty) });
        if (current) started.resolve(turn);
        return turn;
      },
    };
  };
  const answered: (ConfirmedProvider | undefined)[] = [];
  /** One press of the card's button, whose turn opens `link`. */
  const press = (link: string | null = LINK) =>
    answerProvider(
      runs,
      id,
      async (ask: ProviderAsk | undefined) => {
        answered.push(ask?.provider);
        const confirmed = await yesTo(ask, agent, SETTINGS);
        return confirmed && { link, confirmed, current: stillCurrent(id) };
      },
      turns,
    );
  return {
    id,
    workspace,
    /** Runs the turn the application is due, as the app does before any question. */
    begin: (handedBack?: boolean) => goOn(turns(), id, LINK, handedBack),
    press,
    turned: async () => await started.promise,
    states: async () => (await workspace(runsOf(id))).map((run) => run.state),
    question: () => runs.asked.get(id)?.ask?.provider,
    /** The provider each press that counted was a yes to. */
    answered,
    tasks,
  };
}

void test("two quick presses on one question start one run, with one yes", async () => {
  const { begin, press, turned, states, answered, tasks } = await asking();
  await begin();
  await Promise.all([press(), press()]);
  await turned();
  assert.deepEqual(answered, [BEDROCK]);
  assert.deepEqual(tasks, [{}]);
  assert.deepEqual(await states(), ["failed", "ended"]);
});

// After a restart the card still shows, and the app no longer holds what it asked.
void test("a press on a question the app no longer knows asks again, once for two presses", async () => {
  const { press, turned, states, question, answered, tasks } = await asking();
  await Promise.all([press(), press()]);
  await turned();
  assert.deepEqual(answered, [undefined]);
  assert.deepEqual(await states(), ["failed"]);
  assert.deepEqual([question(), tasks], [BEDROCK, []]);
});

void test("a press that starts no run leaves the question for another press", async () => {
  const { begin, press, turned, question, answered, tasks } = await asking();
  await begin();
  // With no link no turn is due, as after the person moved the job.
  await press(null);
  while (question() === undefined) await new Promise((resolve) => setImmediate(resolve));
  await press();
  await turned();
  assert.deepEqual(answered, [BEDROCK, BEDROCK]);
  assert.equal(tasks.length, 1);
});

void test("a press on a question another turn came after starts nothing", async () => {
  const late: Promise<void>[] = [];
  let pressed: (() => Promise<void>) | undefined;
  const { begin, press, answered, states } = await asking(() => {
    if (pressed) late.push(pressed());
  });
  await begin();
  pressed = press;
  await begin();
  await Promise.all(late);
  assert.equal(late.length, 1);
  assert.deepEqual(answered, []);
  assert.deepEqual(await states(), ["failed", "failed"]);
});

const REFUSED = "https://not-kestrel.example/apply/12";

// The turn after Hand back is told of it, so it does not hand over the same sign-in once more.
for (const refused of [undefined, REFUSED])
  void test(`the turn a yes starts still knows of the Hand back${refused ? " after Not this site" : ""}`, async () => {
    const { id, workspace, begin, press, turned, tasks } = await asking();
    if (refused) {
      const run = await workspace(startRun(id, "codex"));
      const evidence = "The posting links here.";
      await workspace(proposeRoute(run, { kind: "employer_site", url: refused, evidence }));
      await workspace(askSite(run, "not-kestrel.example"));
      await workspace(answerCard(id, { domain: "not-kestrel.example", confirmed: false }));
      await workspace(endRun(run, "ended"));
    }
    await begin(true);
    await press();
    await turned();
    assert.deepEqual(tasks, [{ handedBack: true, ...(refused ? { refused } : {}) }]);
  });
