import type { ProviderOverview } from "../../../shared/providers.ts";
import type { CodexOverview } from "../../../shared/settings-info.ts";
import type { ProviderStatus } from "./provider-words.ts";

/** Whether the providers' check is still running, failed, or answered. */
export type CheckPhase = "checking" | "failed" | "answered";

/** Codex's own check, which reads its sign-in and models, while it runs and when it fails. */
export type CodexView = CodexOverview | "loading" | "failed";

export function providerStatus(provider: ProviderOverview, phase: CheckPhase): ProviderStatus {
  if (phase === "checking") return "checking";
  return phase === "failed" ? "error" : provider.state;
}

/** Codex's status comes from its own check, which also finds its tool, never from the list's. */
export function codexStatus(codex: CodexView): ProviderStatus {
  if (codex === "loading") return "checking";
  if (codex === "failed") return "error";
  if (codex.signInFileLocked === true) return "signInLocked";
  return codex.folderUnusable === true ? "folderUnusable" : codex.state;
}
