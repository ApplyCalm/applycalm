// A session beside an application's turns, for a helper or the side chat (ARCHITECTURE §3.7): its own
// folder, its provider's locked-down harness, the read-only profile tools and a deadline, all gone
// before it is over.
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import type { HelperFailure } from "@applycalm/core/helper-events";
import { ModelNotInCatalog, ProviderNotConfirmed } from "@applycalm/harness-bridge/codex/lockdown";
import type { Harness } from "@applycalm/harness-bridge/harness";
import { startHelperSessionTools } from "@applycalm/harness-bridge/tools/helpers";
import type { ToolServer } from "@applycalm/harness-bridge/tools/server";
import { Cause, Effect, Exit, Fiber } from "effect";
import { type ConfirmedProvider, reasonOf } from "./cv-import-run.ts";
import { destinationOf, type Recipient } from "./helper-targets.ts";
import { forcedEnd } from "./forced-end.ts";
import { harnessOf, type RunAgent } from "./run-agent.ts";
import { turnEnds } from "./turn-ends.ts";
import type { Workspace } from "./workspace.ts";

const TOOL_TIMEOUT_SEC = 120;
const TURN_DEADLINE_MS = 180_000;

export interface LockedSessions {
  readonly workspace: Workspace;
  readonly folder: string;
  readonly runs: string;
  /** The provider's own locked-down harness, whatever setup the application's turns run with. */
  readonly harness: (agent: RunAgent, confirmed: ConfirmedProvider | undefined) => Harness<unknown>;
  readonly providers: {
    /** Reads the provider the person confirmed for a Codex account. Any other agent has none. */
    readonly read: (agent: RunAgent) => Promise<ConfirmedProvider | undefined>;
    /** Reads who gets what `agent` is told now. It fails when a Codex does not say. */
    readonly recipient: (agent: RunAgent, stopped: AbortSignal) => Promise<Recipient>;
  };
  /** Keeps in the error log why a session's programs did not end. */
  readonly cleanupFailed: (error: unknown) => void;
  /** Override the turn's deadline in milliseconds (defaults to 180s). */
  readonly deadlineMs?: number;
}

/** One session: who works on it, what it is told, and what stops it. */
export interface LockedSession {
  readonly options: LockedSessions;
  readonly agent: RunAgent;
  /** Whom the person's yes names, unless the session tells the one its asker does. */
  readonly to?: string | undefined;
  readonly prompt: string;
  readonly compactPrompt: string;
  /** What the agent is told, read once nothing else is waited for before it goes. */
  readonly task: () => string | Promise<string>;
  /** Hears that the harness took the task, or is about to get it. */
  readonly started?: () => void;
  readonly stopped: AbortSignal;
  /** What the name of its folder begins with. */
  readonly name: string;
}

/**
 * The agent's answer, or why there is none. After a stop, only its caller knows that it was one.
 * `unconfirmed` says that its Codex sends to a provider the person has to agree to first.
 */
export type SessionEnd =
  | { readonly answer: string }
  | { readonly why: HelperFailure; readonly unconfirmed?: true };

/** The provider would send what the agent is told to another than the person agreed to. */
class RecipientChanged extends Error {}

/** What only says that a harness failed at its work, though its AI was there. */
const AT_WORK: readonly string[] = [
  "stopped",
  "piFailed",
  "openCodeFailed",
  "cliFailed",
  "openCodeCleanup",
  "usageLimit",
];

/** Whether `error` says the provider could not start: missing, signed out or without the model. */
function unready(error: unknown): boolean {
  if (error instanceof ModelNotInCatalog) return true;
  try {
    return !AT_WORK.includes(reasonOf(error));
  } catch {
    // `reasonOf` lets an error of no harness rise, which says nothing of the provider.
    return false;
  }
}

/** The end of a session that `error` stopped. */
function failedBy(error: unknown): SessionEnd {
  if (error instanceof RecipientChanged) return { why: "providerChanged" };
  if (error instanceof ProviderNotConfirmed) return { why: "notReady", unconfirmed: true };
  return { why: unready(error) ? "notReady" : "noAnswer" };
}

/**
 * The provider a Codex may send the session's text to besides OpenAI, read as the text is about to
 * go. The lockdown refuses any other.
 */
async function mayReach(
  { options: { providers }, agent, to }: LockedSession,
  stopped: AbortSignal,
): Promise<ConfirmedProvider | undefined> {
  if (to === undefined) return providers.read(agent);
  if ((await providers.recipient(agent, stopped)).to !== to) throw new RecipientChanged();
  const confirmed = await providers.read(agent);
  return destinationOf(agent, confirmed) === to ? confirmed : undefined;
}

/** What the agent is told, unless its tool would now send it to another than the yes names. */
async function taskOf(session: LockedSession, stopped: AbortSignal): Promise<string> {
  const { options, agent, to } = session;
  const task = await session.task();
  // The settings can change while the task is read. A Codex's lockdown compares by itself.
  if (to === undefined || harnessOf(agent) === "codex") return task;
  if ((await options.providers.recipient(agent, stopped)).to !== to) throw new RecipientChanged();
  return task;
}

/** Runs the session's one turn, which its deadline or a stop interrupts. */
async function turnOf(
  session: LockedSession,
  at: { readonly cwd: string; readonly tools: ToolServer },
): Promise<SessionEnd> {
  const { options, agent, stopped, prompt, compactPrompt, started } = session;
  const provider = await mayReach(session, stopped);
  // No text goes to the AI provider once the session was stopped.
  if (stopped.aborted) return { why: "noAnswer" };
  const task = await taskOf(session, stopped);
  if (stopped.aborted) return { why: "noAnswer" };
  const said: string[] = [];
  let timedOut = false;
  const work = forcedEnd();
  const turn = options.harness(agent, provider).runTurn({
    prompt,
    compactPrompt,
    task,
    cwd: at.cwd,
    server: { ...at.tools, toolTimeoutSec: TOOL_TIMEOUT_SEC },
    ...(started && { started }),
    said: async (words) => {
      said.push(words);
    },
  });
  const fiber = Effect.runFork(work.run(turn));
  // The session has no Force stop of its own, so one that does not answer is ended by force.
  const ends = turnEnds();
  ends.keep(fiber, { over: new AbortController(), work });
  let stopping: Promise<void> | undefined;
  const interrupt = () => {
    stopping ??= ends.stop(fiber, "alone").catch(options.cleanupFailed);
  };
  const timer = setTimeout(() => {
    timedOut = true;
    interrupt();
  }, options.deadlineMs ?? TURN_DEADLINE_MS);
  stopped.addEventListener("abort", interrupt, { once: true });
  try {
    const exit = await Effect.runPromise(Fiber.await(fiber));
    stopping ??= ends.close(fiber).catch(options.cleanupFailed);
    await stopping;
    if (timedOut) return { why: "outOfTime" };
    if (Exit.isFailure(exit)) return failedBy(Cause.squash(exit.cause));
    const completed = exit.value === "completed";
    return completed ? { answer: said.join("\n\n").trim() } : { why: "noAnswer" };
  } finally {
    clearTimeout(timer);
    stopped.removeEventListener("abort", interrupt);
  }
}

/**
 * Runs the session to its end, in a folder and with tools of its own, which go with it. `keep`
 * keeps its end before they go, so what ends meanwhile takes no answer from it. It never fails.
 */
export async function lockedSession(
  session: LockedSession,
  keep: (end: SessionEnd) => Promise<void>,
): Promise<void> {
  const { options, stopped, name } = session;
  let cwd: string | undefined;
  let tools: ToolServer | undefined;
  try {
    if (stopped.aborted) return await keep({ why: "noAnswer" });
    cwd = await mkdtemp(join(options.runs, `${name}-`));
    tools = await startHelperSessionTools(options.folder);
    await keep(await turnOf(session, { cwd, tools }));
  } catch (error) {
    await keep(failedBy(error));
  } finally {
    await tools?.stop().catch(options.cleanupFailed);
    if (cwd !== undefined)
      await rm(cwd, { recursive: true, force: true }).catch(options.cleanupFailed);
  }
}
