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
import {
  CodexNotFound,
  CodexNotPinned,
  CodexSignedOut,
  NoModel,
} from "@applycalm/harness-bridge/codex/probe";
import { CatalogUnread } from "@applycalm/harness-bridge/codex/session";
import type { Harness } from "@applycalm/harness-bridge/harness";
import type { ImportProposal } from "@applycalm/harness-bridge/tools/import";
import { type ImportFileText, importTurn } from "@applycalm/harness-bridge/tools/import-task";
import { startImportTools } from "@applycalm/harness-bridge/tools/server";
import { Effect, Result } from "effect";

/** Why Codex would not run, in words the page has for each. */
export type RefusedReason =
  | "codexMissing"
  | "codexVersion"
  | "signedOut"
  | "provider"
  | "serverName"
  | "stopped";

export type FindOutcome =
  | { readonly kind: "found"; readonly proposal: ImportProposal }
  | { readonly kind: "nothing" }
  | { readonly kind: "refused"; readonly reason: RefusedReason };

const REASONS: readonly (readonly [new (...args: never[]) => object, RefusedReason])[] = [
  [CodexNotFound, "codexMissing"],
  [CodexNotPinned, "codexVersion"],
  [CodexSignedOut, "signedOut"],
  [ProviderNotConfirmed, "provider"],
  [ServerNameTaken, "serverName"],
  [CodexGone, "stopped"],
  [CodexRefused, "stopped"],
  [CatalogUnread, "stopped"],
  [ModelNotInCatalog, "stopped"],
  [NoModel, "stopped"],
];

/** The page's reason for one of Codex's refusals. Any other error is the app's own, and rises. */
export function reasonOf(error: unknown): RefusedReason {
  const known = REASONS.find(([kind]) => error instanceof kind);
  if (known === undefined) throw error;
  return known[1];
}

// How long the harness waits for the import tool. A proposal is checked and passed on at once.
const TOOL_TIMEOUT_SEC = 60;

/** Runs the agent's one turn on `files`, in a new folder under `runs` that is gone after it. */
export async function findEntries<E>(
  files: readonly ImportFileText[],
  harness: Harness<E>,
  runs: string,
): Promise<FindOutcome> {
  const cwd = await mkdtemp(join(runs, "import-"));
  let found: ImportProposal | undefined;
  const tools = await startImportTools({
    files: files.map((file) => file.name),
    propose: (proposal) => {
      found = proposal;
    },
  });
  try {
    const server = { ...tools, toolTimeoutSec: TOOL_TIMEOUT_SEC };
    const ended = await Effect.runPromise(
      Effect.result(harness.runTurn({ ...importTurn(files), cwd, server })),
    );
    if (Result.isFailure(ended)) return { kind: "refused", reason: reasonOf(ended.failure) };
    // A proposal the tool took is whole, however the turn ended after it.
    if (found !== undefined) return { kind: "found", proposal: found };
    return ended.success === "completed"
      ? { kind: "nothing" }
      : { kind: "refused", reason: "stopped" };
  } finally {
    await tools.stop();
    await rm(cwd, { recursive: true, force: true });
  }
}
