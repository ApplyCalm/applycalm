// The agent's turn of one CV import (ARCHITECTURE §7, step 1): the files' text goes to the harness,
// and what it finds comes back through the import tool, in a folder made for the run alone.
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { CodexGone, CodexRefused } from "@applycalm/harness-bridge/codex/client";
import {
  ModelNotInCatalog,
  ProviderNotConfirmed,
  ServerNameTaken,
  type UserSetup,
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
import type { RefusedReason } from "../shared/import.ts";

export type FindOutcome =
  | { readonly kind: "found"; readonly proposal: ImportProposal }
  | { readonly kind: "nothing" }
  | { readonly kind: "refused"; readonly reason: RefusedReason }
  /** The person's Codex sends runs to a provider they have not confirmed (ARCHITECTURE §3.3). */
  | { readonly kind: "provider"; readonly provider: ConfirmedProvider };

/** Where a person's Codex sends its runs, as the lockdown reads it from their settings. */
export type ConfirmedProvider = UserSetup["provider"];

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
    // A proposal the tool took is whole and checked, so it is kept however the turn ended after
    // it, Codex stopping included, as the owner chose on 2026-12-02.
    if (found !== undefined) return { kind: "found", proposal: found };
    if (Result.isFailure(ended)) {
      const { failure } = ended;
      if (failure instanceof ProviderNotConfirmed) {
        return { kind: "provider", provider: { name: failure.name, address: failure.address } };
      }
      return { kind: "refused", reason: reasonOf(failure) };
    }
    return ended.success === "completed"
      ? { kind: "nothing" }
      : { kind: "refused", reason: "stopped" };
  } finally {
    await tools.stop();
    await rm(cwd, { recursive: true, force: true });
  }
}
