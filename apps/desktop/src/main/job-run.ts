// The run a job link starts, in the main process (ARCHITECTURE §5, steps 1 to 5): the application
// and its runs in the workspace, the run's tools on the app's one tab, and each turn on the
// person's Codex, which the person can stop.
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { actTab } from "@applycalm/browser-engine/act";
import { addressToOpen } from "@applycalm/browser-engine/address";
import { isRestricted } from "@applycalm/browser-engine/guard/restricted";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { type PageReader, pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { addApplication, applicationFolder } from "@applycalm/core/applications";
import { chooseCv, skipFit } from "@applycalm/core/fit";
import { addRunEvent, answerSite, confirmedHosts, endRun, startRun } from "@applycalm/core/runs";
import type { Harness, HarnessTurn } from "@applycalm/harness-bridge/harness";
import type { BrowserRun } from "@applycalm/harness-bridge/tools/browser";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import { startRunTools, type ToolServer } from "@applycalm/harness-bridge/tools/server";
import type { WebContents } from "electron";
import { Effect, Fiber } from "effect";
import type { ProviderStore } from "./codex-provider.ts";
import type { ConfirmedProvider } from "./cv-import-run.ts";
import { goOn, type NextTurns, turnThenFit } from "./job-next.ts";
import { turnEnd } from "./job-turn-end.ts";
import type { Workspace } from "./workspace.ts";

export interface JobRunOptions {
  readonly workspace: Workspace;
  /** The workspace's folder, which holds each application's folder. */
  readonly folder: string;
  /** The folder each turn makes a folder of its own in. */
  readonly runs: string;
  /** The harness for one turn, locked down to the provider the person confirmed, if any. */
  readonly harness: (confirmed: ConfirmedProvider | undefined) => Harness<unknown>;
  readonly providers: ProviderStore;
  /** The app's one tab, made when a run first needs it. */
  readonly tab: () => WebContents;
  /** Tells the page that the application's feed changed. */
  readonly changed: (application: number) => void;
}

/** What a link the person sent started. A restricted site starts nothing (ARCHITECTURE §5). */
export type StartResult =
  | { readonly kind: "started"; readonly application: number }
  | { readonly kind: "restricted"; readonly site: string }
  | { readonly kind: "notLink" };

/**
 * One turn of an application's run: the job link, what the agent is told, and the tools of run
 * `run` when the turn has its own, as tailoring does. Without them it has the run's tools.
 */
export interface TurnScope {
  readonly application: number;
  readonly link: string;
  readonly turn: Pick<HarnessTurn, "prompt" | "compactPrompt" | "task">;
  readonly tools?: (run: number) => Promise<ToolServer>;
}

// How long the harness waits for one of ApplyCalm's tools. Reading a slow page takes the longest.
const TOOL_TIMEOUT_SEC = 120;

/** What the feed shows of an address: its host and path, as the approved run shows it. */
const shown = (address: string) => {
  const url = new URL(address);
  return `${url.host}${url.pathname}`;
};

/** The link the person sent, as the tab would open it, or why it starts no run. */
export function linkToRun(sent: string): { readonly link: string } | StartResult {
  const address = addressToOpen(sent.trim());
  if (address === undefined) return { kind: "notLink" };
  if (isRestricted(address.hostname))
    return { kind: "restricted", site: address.hostname.replace(/^www\./, "") };
  return { link: address.href };
}

/**
 * The tab's tools for one turn: what they open and read joins the run's feed. A call still in
 * flight when its turn ends, as at the person's Stop, acts and records nothing after the end.
 */
function browserRun(options: JobRunOptions, reader: PageReader, scope: TurnRun): BrowserRun {
  const { workspace, folder, changed } = options;
  const { application, link, run, cwd, ended } = scope;
  const atWork = () => {
    if (ended.aborted) throw new Error("The turn has ended.");
  };
  return {
    snapshot: async () => {
      atWork();
      const read = await reader.snapshot();
      changed(application);
      return read;
    },
    navigate: async (target) => {
      atWork();
      const result = await navigateTab(options.tab(), reader, link, target);
      atWork();
      if (target.kind === "job-link" && "opened" in result) {
        const detail = shown(result.opened.address);
        await workspace(addRunEvent(run, { kind: "step", step: "openedJob", detail }));
      }
      changed(application);
      return result;
    },
    act: async (action) => {
      // Before the job is recorded the application has no folder, so an upload finds no file.
      const dir = await workspace(applicationFolder(application));
      const hosts = await workspace(confirmedHosts(application));
      const scopeOfAct = { folder: dir === null ? cwd : join(folder, dir), confirmedHosts: hosts };
      atWork();
      return actTab(reader, scopeOfAct, action);
    },
  };
}

/** A turn that started: its run, its folder, its tool server and the fiber of the harness. */
interface Begun {
  readonly run: number;
  readonly cwd: string;
  readonly tools: ToolServer;
  readonly fiber: Fiber.Fiber<string, unknown>;
  /** Ends the turn for its tools, before its end is kept. */
  readonly turnOver: AbortController;
}

/** A turn at work: its scope, its run in the workspace and the folder made for it. */
interface TurnRun extends TurnScope {
  readonly run: number;
  readonly cwd: string;
  /** Aborted once the turn has ended. */
  readonly ended: AbortSignal;
}

export interface JobRuns {
  readonly start: (sent: string) => Promise<StartResult>;
  /** Runs the turn the application is due, as Try again does (job-next.ts). */
  readonly goOn: (application: number, link: string) => Promise<void>;
  /** Runs a first or look-again turn, then the fit turn when it is due. */
  readonly turnThenFit: (scope: TurnScope) => Promise<void>;
  /** The person's Stop: the turn at work ends, and the run keeps that the person stopped it. */
  readonly stop: (application: number) => Promise<void>;
  /** Whether a turn of `application` is at work now. */
  readonly working: (application: number) => boolean;
  /** The provider the last turn of `application` asked about, which the person confirmed. */
  readonly asked: (application: number) => ConfirmedProvider | undefined;
  readonly answerSite: (
    application: number,
    answer: { readonly domain: string; readonly confirmed: boolean },
  ) => Promise<void>;
  /** The person's Tailor and fill on the fit card, with the CV they kept. */
  readonly chooseCv: (application: number, cv: number) => Promise<void>;
  /** The person's Skip on the fit card. */
  readonly skip: (application: number) => Promise<void>;
}

/** What every turn of the runs shares. */
interface Runs {
  readonly options: JobRunOptions;
  /** The fiber of each application's turn at work. */
  readonly working: Map<number, Fiber.Fiber<string, unknown>>;
  /** The provider each application's last turn asked about. */
  readonly asked: Map<number, ConfirmedProvider>;
  /** The turns the person stopped, where any other turn stopped was stopped for a newer one. */
  readonly stoppedByPerson: WeakSet<Fiber.Fiber<string, unknown>>;
  readonly readerFor: (application: number) => Promise<PageReader>;
}

/** Every tool of the run, on the application's tab. */
async function runTools(runs: Runs, scope: TurnRun): Promise<ToolServer> {
  const reader = await runs.readerFor(scope.application);
  const { folder } = runs.options;
  return startRunTools(
    { folder, application: scope.application, run: scope.run },
    browserRun(runs.options, reader, scope),
  );
}

/** Starts the turn's run, tools and fiber. A step that fails ends the run before it rises. */
async function begin(runs: Runs, scope: TurnScope): Promise<Begun> {
  const { options, working } = runs;
  const { workspace, changed } = options;
  await Promise.all([...working.values()].map((fiber) => stopFiber(fiber)));
  const run = await workspace(startRun(scope.application, "codex"));
  changed(scope.application);
  const made: { cwd?: string; tools?: ToolServer } = {};
  const turnOver = new AbortController();
  try {
    const cwd = await mkdtemp(join(options.runs, "job-"));
    made.cwd = cwd;
    const tools = await (scope.tools?.(run) ??
      runTools(runs, { ...scope, run, cwd, ended: turnOver.signal }));
    made.tools = tools;
    const harness = options.harness(await options.providers.read());
    const server = { ...tools, toolTimeoutSec: TOOL_TIMEOUT_SEC };
    const fiber = Effect.runFork(harness.runTurn({ ...scope.turn, cwd, server }));
    working.set(scope.application, fiber);
    // The page learns the turn is at work, so it shows Stop.
    changed(scope.application);
    return { run, cwd, tools, fiber, turnOver };
  } catch (error) {
    turnOver.abort();
    await workspace(endRun(run, "failed", { kind: "ended", reason: "stopped" }));
    await made.tools?.stop();
    if (made.cwd !== undefined) await rm(made.cwd, { recursive: true, force: true });
    changed(scope.application);
    throw error;
  }
}

/**
 * Waits for the turn's end and keeps it, and answers whether it ended with its work done. An error
 * of the app's own ends the run, then rises.
 */
async function finish(runs: Runs, scope: TurnScope, begun: Begun): Promise<boolean> {
  const { run, cwd, tools, fiber } = begun;
  const { workspace, changed } = runs.options;
  try {
    const exit = await Effect.runPromise(Fiber.await(fiber));
    begun.turnOver.abort();
    const ended = await ending(
      () => turnEnd(exit, { byPerson: runs.stoppedByPerson.has(fiber) }),
      () => workspace(endRun(run, "failed")),
    );
    if (ended.state === "failed" && ended.provider !== undefined) {
      runs.asked.set(scope.application, ended.provider);
    }
    await workspace(endRun(run, ended.state, ended.note));
    return ended.state === "ended" && ended.note === undefined;
  } finally {
    // A newer turn of the application may have started since, and it stays at work.
    if (runs.working.get(scope.application) === fiber) runs.working.delete(scope.application);
    await tools.stop();
    await rm(cwd, { recursive: true, force: true });
    changed(scope.application);
  }
}

/** The runs of every application, one turn at a time, since the app has one tab. */
export function jobRuns(options: JobRunOptions): JobRuns {
  const { workspace, changed } = options;
  const working = new Map<number, Fiber.Fiber<string, unknown>>();
  const asked = new Map<number, ConfirmedProvider>();
  let reading: { readonly application: number; readonly reader: PageReader } | undefined;

  // One reader for each application, as its named hosts are its own (ARCHITECTURE §4.4).
  const readerFor = async (application: number) => {
    if (reading?.application === application) return reading.reader;
    await reading?.reader.close();
    reading = { application, reader: pageReaderFor(options.tab()) };
    return reading.reader;
  };
  const stoppedByPerson = new WeakSet<Fiber.Fiber<string, unknown>>();
  const runs: Runs = { options, working, asked, stoppedByPerson, readerFor };

  // Turns start one at a time, so a second press cannot start a turn the first one misses, and
  // `when` is asked just before the turn starts, after every turn queued before it.
  let starting: Promise<unknown> = Promise.resolve();
  const queued = async (scope: TurnScope, when: () => boolean) => {
    const begun = starting.then(() => (when() ? begin(runs, scope) : undefined));
    starting = Promise.allSettled([begun]);
    const started = await begun;
    if (started === undefined) return false;
    return finish(runs, scope, started);
  };
  const next: NextTurns = {
    workspace,
    folder: options.folder,
    changed,
    runTurn: (scope) => queued(scope, () => true),
    // A turn that ended well left `working`, so any turn there now started after it.
    runIfIdle: (scope) => queued(scope, () => working.size === 0),
  };
  const kept = async (application: number, change: Parameters<Workspace>[0]) => {
    await workspace(change);
    changed(application);
  };

  return {
    start: (sent) => startJob(options, next, sent),
    goOn: (application, link) => goOn(next, application, link),
    turnThenFit: (scope) => turnThenFit(next, scope),
    stop: async (application) => {
      const fiber = working.get(application);
      if (fiber === undefined) return;
      stoppedByPerson.add(fiber);
      await stopFiber(fiber);
    },
    working: (application) => working.has(application),
    asked: (application) => asked.get(application),
    answerSite: (application, answer) => kept(application, answerSite(application, answer)),
    chooseCv: (application, cv) => kept(application, chooseCv(application, cv)),
    skip: (application) => kept(application, skipFit(application)),
  };
}

/** `read`'s answer, or, when it throws, `fail` run before the error rises. */
async function ending<A>(read: () => A, fail: () => Promise<void>): Promise<A> {
  try {
    return read();
  } catch (error) {
    await fail();
    throw error;
  }
}

const stopFiber = (fiber: Fiber.Fiber<string, unknown>) =>
  Effect.runPromise(Fiber.interrupt(fiber));

/**
 * Starts the run of the link the person sent: a new application for it, and its first turn, which
 * goes on after the answer. A turn that fails with an error of the app's own rises from there.
 */
async function startJob(
  options: JobRunOptions,
  next: NextTurns,
  sent: string,
): Promise<StartResult> {
  const checked = linkToRun(sent);
  if (!("link" in checked)) return checked;
  const { link } = checked;
  const application = await options.workspace(
    addApplication({
      company: null,
      roleTitle: null,
      location: null,
      sourceUrl: link,
      status: "in_progress",
    }),
  );
  void turnThenFit(next, { application, link, turn: jobTurn(link) });
  return { kind: "started", application };
}
