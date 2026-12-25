// An application whose side chat the tests ask in, with the scripted agent that answers.
import assert from "node:assert/strict";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { helpersOf } from "@applycalm/core/helpers";
import { answerQuestion, askQuestion } from "@applycalm/core/questions";
import { listConfirmedSites, revokeConfirmedSite, startRun, endRun } from "@applycalm/core/runs";
import { sideChatOf } from "@applycalm/core/side-chat";
import { type FakeEnd, fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { HarnessTurn } from "@applycalm/harness-bridge/harness";
import type { PickedCodex } from "../../src/main/import-harness.ts";
import { type JobRunOptions, type JobRuns, jobRuns } from "../../src/main/job-run.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import { askSide, type SideServices } from "../../src/main/side-chat-ask.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import type { SideAsk } from "../../src/shared/side-chat.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { addSupportCv, choose, confirm, JOB, LINK, ORCHARD } from "./approved-fill.ts";
import { inWorkspace, setup } from "./job-run-setup.ts";

const SETTINGS: Settings = { language: "en", appearance: "light" };

export interface Beside {
  readonly workspace: Workspace;
  readonly folder: string;
  readonly application: number;
  readonly jobs: JobRuns;
  /** Each harness made, its own setup or not, and the turn it ran. */
  readonly made: { readonly ownSetup: boolean | undefined; readonly picked?: PickedCodex }[];
  readonly turns: HarnessTurn[];
  readonly ask: (text: string, change?: Partial<SideAsk>) => ReturnType<typeof askSide>;
  readonly chat: () => Promise<{ state: string; why: string | null; answer: string | null }[]>;
  /** Ends once the page was told of a change after which no question of the side chat works. */
  readonly settled: () => Promise<void>;
  /** Ends once the page was told of a change after which no helper of the application works. */
  readonly helped: () => Promise<void>;
  /** The changes the page heard: those of the application, and those of its side chat. */
  readonly heard: { application: number; side: number };
  /** What the error log would keep of the sessions' ends. */
  readonly unsaved: readonly unknown[];
  /** The id of the side chat's last question. */
  readonly last: () => Promise<number>;
  /** Does `then` as the page hears the next change of the side chat. */
  readonly onNextChange: (then: () => void) => void;
  /** Holds the app's next call to its store. */
  readonly holdNext: () => Held;
}

interface Held {
  readonly reached: PromiseWithResolvers<void>;
  readonly released: PromiseWithResolvers<void>;
}

/** The store as the app calls it, whose next call a test can hold. */
function holding(workspace: Workspace) {
  let next: Held | undefined;
  const held: Workspace = async (effect) => {
    const hold = next;
    next = undefined;
    hold?.reached.resolve();
    await hold?.released.promise;
    return workspace(effect);
  };
  const holdNext = () => {
    next = { reached: Promise.withResolvers(), released: Promise.withResolvers() };
    return next;
  };
  return { held, holdNext };
}

/** The scripted agent, with what each session of it was made with and told. */
function recorded(end: FakeEnd) {
  const [made, turns]: [Beside["made"], HarnessTurn[]] = [[], []];
  const makes: JobRunOptions["harness"] = (_confirmed, ownSetup, picked) => {
    made.push({ ownSetup, ...(picked && { picked }) });
    const harness = fakeHarness([], end);
    return {
      ...harness,
      runTurn: (turn) => {
        turns.push(turn);
        return harness.runTurn(turn);
      },
    };
  };
  return { made, turns, makes };
}

/** The changes the page hears of, and an end once one came after which `stands` holds. */
function changes() {
  let told = Promise.withResolvers<void>();
  const hear = () => {
    told.resolve();
    told = Promise.withResolvers();
  };
  const until = async (stands: () => Promise<boolean>) => {
    // Taken before the read, so a change that comes during it still ends the wait.
    for (let next = told; !(await stands()); next = told) await next.promise;
  };
  return { hear, until };
}

/** What the side chat of `application` holds, and an end once no question of it works. */
function watched(workspace: Workspace, application: number, jobs: JobRuns, heard: Beside["heard"]) {
  const { hear, until } = changes();
  let onNext: (() => void) | undefined;
  jobs.sideChats.hears((id) => {
    assert.equal(id, application);
    heard.side += 1;
    const then = onNext;
    onNext = undefined;
    then?.();
    hear();
  });
  const chat = async () =>
    (await workspace(sideChatOf(application))).map(({ state, why, answer }) => ({
      state,
      why,
      answer,
    }));
  const settled = () => until(async () => (await chat()).every(({ state }) => state !== "working"));
  const last = async () => {
    const question = (await workspace(sideChatOf(application))).at(-1);
    assert.ok(question);
    return question.id;
  };
  const onNextChange = (then: () => void) => void (onNext = then);
  return { chat, settled, last, onNextChange };
}

const NO_JOB: Parameters<typeof addApplication>[0] = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: LINK,
  status: "in_progress",
};

/** An application with no job yet, whose side chat answers as `end` says. */
export const besideIn = (end: FakeEnd, body: (at: Beside) => Promise<void>) =>
  inWorkspace(async (workspace, folder) => {
    const { made, turns, makes } = recorded(end);
    const { options } = await setup(workspace, folder, makes);
    const application = await workspace(addApplication(NO_JOB));
    const heard = { application: 0, side: 0 };
    const unsaved: unknown[] = [];
    const { held, holdNext } = holding(workspace);
    const { hear, until } = changes();
    const helped = () =>
      until(async () =>
        (await workspace(helpersOf(application))).every(({ state }) => state !== "working"),
      );
    const jobs = jobRuns({
      ...options,
      workspace: held,
      changed: () => {
        heard.application += 1;
        hear();
      },
      cleanupFailed: (error) => void unsaved.push(error),
    });
    const services: SideServices = {
      workspace,
      runs: jobs,
      settings: () => SETTINGS,
      agentOf: (picked) => runAgent(folder, SETTINGS, picked),
      piLevels: () => undefined,
      cliListed: (model) => model === "claude/opus",
      cliLevels: () => ["low", "high"],
      directModels: new Map(),
    };
    const ask: Beside["ask"] = (text, change) =>
      askSide(services, { application: String(application), text, to: "codex:own", ...change });
    const chat = watched(workspace, application, jobs, heard);
    const at = { workspace, folder, application, jobs, made, turns, ask, heard, unsaved, holdNext };
    try {
      await body({ ...at, ...chat, helped });
    } finally {
      await jobs.quit();
    }
  });

/** The saved answers the person keeps, one with a fact no agent is handed. */
const SAVED = [
  { question: "What is your notice period?", text: "Four weeks" },
  { question: "What is your passport number?", text: "X1234567" },
];

/** Records the job of `at`, confirms its employer's site and chooses the CV, with SAVED kept. */
export async function onSite({ workspace, folder, application }: Beside): Promise<void> {
  await workspace(recordJob(folder, application, JOB));
  await confirm(workspace, application, ORCHARD);
  const cv = await addSupportCv(workspace);
  const run = await workspace(startRun(application, "codex"));
  await choose(workspace, application, run, cv);
  for (const { question, text } of SAVED) {
    const number = await workspace(askQuestion(run, { question }));
    await workspace(answerQuestion(application, { number, text, save: true }));
  }
  await workspace(endRun(run, "ended"));
}

/** Removes the site of `at` in Settings, before anything at work hears of it. */
export async function revoke({
  workspace,
  application,
}: Pick<Beside, "workspace" | "application">): Promise<void> {
  const rows = await workspace(listConfirmedSites);
  const site = rows.find((row) => row.applicationId === application);
  assert.ok(site);
  await workspace(revokeConfirmedSite(site.id));
}

/** The person's press on Remove beside the site of `at` in Settings. */
export async function takeBack(at: Beside): Promise<void> {
  await revoke(at);
  await at.jobs.siteTakenBack();
}
