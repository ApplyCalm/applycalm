// The agent's turn of one CV import (ARCHITECTURE §7, step 1): the files' text goes to the harness,
// and what it finds comes back through the import tool, in a folder made for the run alone.
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { CodexGone, CodexRefused } from "@applycalm/harness-bridge/codex/client";
import {
  ModelNotInCatalog,
  ProviderNotConfirmed,
  ServerNameTaken,
} from "@applycalm/harness-bridge/codex/lockdown";
import { ConfigUnread, type Provider } from "@applycalm/harness-bridge/codex/provider";
import { CliFailure } from "@applycalm/harness-bridge/cli/provider";
import { PiFailure } from "@applycalm/harness-bridge/pi/harness";
import { AcpFailure } from "@applycalm/harness-bridge/opencode/harness";
import { CodexNotFound, CodexSignedOut, NoModel } from "@applycalm/harness-bridge/codex/probe";
import { CatalogUnread } from "@applycalm/harness-bridge/codex/session";
import { CodexTurnFailed } from "@applycalm/harness-bridge/codex/turn-failure";
import type { Harness, HarnessTurn } from "@applycalm/harness-bridge/harness";
import type { ImportProposal } from "@applycalm/harness-bridge/tools/import";
import { type ImportFileText, importTurn } from "@applycalm/harness-bridge/tools/import-task";
import { startImportTools, type ToolServer } from "@applycalm/harness-bridge/tools/server";
import { AgentStep } from "@applycalm/core/run-events";
import { Effect, type Exit, Fiber, Result, Schema } from "effect";
import type { RefusedReason } from "../shared/import.ts";
import { UnusableHome } from "./codex-sessions.ts";
import { AccountFolderChanged, AccountRemoved, CodexHomeChanged } from "./codex-accounts.ts";
import { InvalidProviderFile } from "./codex-provider.ts";
import { SignInLocked } from "./sign-in-file.ts";
import { SecretUnreadable } from "./tool-secrets.ts";

/** How a turn ended whose agent handed its tool nothing. */
export type Unfound =
  | { readonly kind: "nothing" }
  | {
      readonly kind: "refused";
      readonly reason: RefusedReason;
      /** For `usageLimit`: when the limit resets, where the tool said. */
      readonly resetsAt?: string;
      /** For `cliFailed`: where the tool stopped. */
      readonly step?: AgentStep;
    }
  /** The person's Codex sends runs to a provider they have not confirmed (ARCHITECTURE §3.3). */
  | { readonly kind: "provider"; readonly provider: ConfirmedProvider }
  /** The person pressed Stop. */
  | { readonly kind: "cancelled" };

export type FindOutcome = { readonly kind: "found"; readonly proposal: ImportProposal } | Unfound;

/** Where a person's Codex sends its runs, as the lockdown reads it from their settings. */
export type ConfirmedProvider = Provider;

/** The provider `asked` names, which the person may confirm. */
export const providerAsked = ({
  name,
  address,
  backend,
  service,
  hash,
}: ProviderNotConfirmed): Provider => ({
  name,
  address,
  ...(backend === undefined ? {} : { backend }),
  ...(service === undefined ? {} : { service }),
  ...(hash === undefined ? {} : { hash }),
});

/**
 * What the person reads of a provider: its address, or its service or name with none, and the ChatGPT
 * address their settings name, each on its own line. The lockdown asks only when one of the three is set.
 */
export const providerLabel = ({ name, address, service, backend }: Provider) => {
  const parts = [address ?? service ?? name, backend].filter((part) => typeof part === "string");
  return [...new Set(parts)].join("\n");
};

/** The question about `provider`. One with no address ApplyCalm can tell comes before every run. */
export const providerQuestion = (provider: Provider) => ({
  kind: "provider" as const,
  provider: providerLabel(provider),
  ...(provider.service === undefined ? {} : { eachTime: true as const }),
});

const REASONS: readonly (readonly [new (...args: never[]) => object, RefusedReason])[] = [
  [AcpFailure, "openCodeFailed"],
  [PiFailure, "piFailed"],
  [CliFailure, "cliFailed"],
  [CodexNotFound, "codexMissing"],
  [SignInLocked, "signInLocked"],
  [CodexSignedOut, "signedOut"],
  [ProviderNotConfirmed, "provider"],
  [ServerNameTaken, "serverName"],
  [CodexHomeChanged, "homeChanged"],
  [AccountFolderChanged, "accountFolderChanged"],
  [InvalidProviderFile, "stopped"],
  [ConfigUnread, "stopped"],
  [UnusableHome, "folderUnusable"],
  [SecretUnreadable, "stopped"],
  [AccountRemoved, "stopped"],
  [CodexGone, "stopped"],
  [CodexRefused, "stopped"],
  [CodexTurnFailed, "stopped"],
  [CatalogUnread, "stopped"],
  [ModelNotInCatalog, "stopped"],
  [NoModel, "stopped"],
];

/** The usage limit of the person's AI that ended a turn, if one did (T3_FEATURES §2). */
export const limitReached = (error: unknown) =>
  error instanceof CodexTurnFailed ||
  error instanceof CliFailure ||
  error instanceof AcpFailure ||
  error instanceof PiFailure
    ? error.limit
    : undefined;

const isAgentStep = Schema.is(AgentStep);

/** Where a provider's own tool stopped, for a failure whose reason names no step of its own. */
export const stepOf = (error: unknown): { readonly step?: AgentStep } =>
  error instanceof CliFailure && isAgentStep(error.step) ? { step: error.step } : {};

/** The page's reason for one of Codex's refusals. Any other error is the app's own, and rises. */
export function reasonOf(error: unknown): RefusedReason {
  if (limitReached(error) !== undefined) return "usageLimit";
  if (
    error instanceof PiFailure &&
    (error.step === "effort" || error.step === "set_thinking_level")
  )
    return "piEffort";
  if (error instanceof CliFailure && error.step === "missing") return "cliMissing";
  if (error instanceof CliFailure && error.step === "sign-in") return "cliSignedOut";
  if (error instanceof CliFailure && error.step === "effort") return "cliEffort";
  if (error instanceof AcpFailure && error.step === "effort") return "openCodeEffort";
  if (error instanceof AcpFailure && error.step === "cleanup") return "openCodeCleanup";
  const known = REASONS.find(([kind]) => error instanceof kind);
  if (known === undefined) throw error;
  return known[1];
}

// How long the harness waits for the turn's tool. What it is given is checked and passed on at once.
const TOOL_TIMEOUT_SEC = 60;

/** Runs `turn`, interrupted once `stop` aborts, and gives how it ended. */
async function stoppable<A, E>(
  turn: Effect.Effect<A, E>,
  stop: AbortSignal,
): Promise<Exit.Exit<A, E>> {
  const fiber = Effect.runFork(turn);
  const interrupt = () => {
    void Effect.runPromise(Fiber.interrupt(fiber));
  };
  stop.addEventListener("abort", interrupt, { once: true });
  // A Stop that came before the listener would never reach it.
  if (stop.aborted) interrupt();
  try {
    return await Effect.runPromise(Fiber.await(fiber));
  } finally {
    stop.removeEventListener("abort", interrupt);
  }
}

const joined = (line: string): string => line.replaceAll(/\s*[\r\n]\s*/g, " ").trim();

/**
 * The proposal with every bullet on one line. A file wraps a long line, and the agent may copy the
 * break with it, which My profile's form would read as two bullets and renumber the ones below.
 */
export function onOneLine(proposal: ImportProposal): ImportProposal {
  const entries = proposal.entries.map((entry) => ({
    ...entry,
    bullets: entry.bullets.map(joined).filter((line) => line !== ""),
  }));
  return { ...proposal, entries };
}

/** A turn whose agent hands ApplyCalm one thing, through a tool made for the turn. */
export interface ToolTurn<T> {
  /** What the name of its folder begins with. */
  readonly folder: string;
  readonly words: Pick<HarnessTurn, "prompt" | "compactPrompt" | "task">;
  /** Starts its tools, which give `keep` what the agent hands over. */
  readonly tools: (keep: (found: T) => void) => Promise<ToolServer>;
  /** Hears that the agent gets its task now, which nothing before could still refuse or stop. */
  readonly starts?: () => void;
}

/**
 * Runs `turn` to its end or to a Stop through `stop`, and gives what `kept` holds of it by then,
 * or how it ended with nothing.
 */
export async function turnEnd<T, E>(
  turn: Effect.Effect<string, E>,
  stop: AbortSignal,
  kept: () => { readonly found: T } | undefined,
): Promise<{ readonly kind: "found"; readonly found: T } | Unfound> {
  const exit = await stoppable(Effect.result(turn), stop);
  // A Stop keeps nothing, even what the tool took before it (owner, 2026-12-07).
  if (stop.aborted) return { kind: "cancelled" };
  const ended = await Effect.runPromise(exit);
  // What the tool took is whole and checked, so it is kept however the turn ended after it,
  // Codex stopping included, as the owner chose for an import on 2026-12-02.
  const has = kept();
  if (has !== undefined) return { kind: "found", found: has.found };
  if (Result.isFailure(ended)) {
    const { failure } = ended;
    if (failure instanceof ProviderNotConfirmed) {
      return { kind: "provider", provider: providerAsked(failure) };
    }
    const resetsAt = limitReached(failure)?.resetsAt;
    const reason = reasonOf(failure);
    const reset = resetsAt === undefined ? {} : { resetsAt };
    return {
      kind: "refused",
      reason,
      ...reset,
      ...(reason === "cliFailed" ? stepOf(failure) : {}),
    };
  }
  return ended.success === "completed"
    ? { kind: "nothing" }
    : { kind: "refused", reason: "stopped" };
}

/**
 * Runs the agent's one turn, in a new folder under `runs` that is gone after it. A Stop through
 * `stop` ends the turn.
 */
export async function toolTurn<T, E>(
  { folder, words, tools: startTools, starts }: ToolTurn<T>,
  harness: Harness<E>,
  runs: string,
  stop: AbortSignal,
): Promise<{ readonly kind: "found"; readonly found: T } | Unfound> {
  if (stop.aborted) return { kind: "cancelled" };
  const cwd = await mkdtemp(join(runs, folder));
  try {
    let found: T | undefined;
    const tools = await startTools((given) => {
      found = given;
    });
    try {
      // A Stop while the folder and the tools started ends the run before Codex starts.
      if (stop.aborted) return { kind: "cancelled" };
      const server = { ...tools, toolTimeoutSec: TOOL_TIMEOUT_SEC };
      starts?.();
      return await turnEnd(harness.runTurn({ ...words, cwd, server }), stop, () =>
        found === undefined ? undefined : { found },
      );
    } finally {
      await tools.stop();
    }
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

/** Runs the agent's one turn on the import's `files`. */
export async function findEntries<E>(
  files: readonly ImportFileText[],
  harness: Harness<E>,
  runs: string,
  stop: AbortSignal,
): Promise<FindOutcome> {
  const turn: ToolTurn<ImportProposal> = {
    folder: "import-",
    words: importTurn(files),
    tools: (keep) =>
      startImportTools({
        files: files.map((file) => file.name),
        cvEach: true,
        propose: (proposal) => keep(onOneLine(proposal)),
      }),
  };
  const ended = await toolTurn(turn, harness, runs, stop);
  return ended.kind === "found" ? { kind: "found", proposal: ended.found } : ended;
}
