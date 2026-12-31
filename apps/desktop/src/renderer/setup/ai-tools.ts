// The AI programs the set-up offers, and how each stands on this computer.
import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import { type ProviderId, PROVIDER_IDS } from "../../shared/providers.ts";
import { cliOf, type Settings, type SettingsChange } from "../../shared/settings.ts";
import { type CliView, signInOf } from "../settings/providers/cli-models.ts";
import {
  type CodexView,
  codexStatus,
  overviewOf,
  type ProvidersRead,
  signInStatus,
} from "../settings/providers/provider-status.ts";
import type { ProvidersSectionProps } from "../settings/providers/ProvidersSection.tsx";

/** The programs a person signs in to with an account. Pi and OpenCode take API keys, in Settings. */
export type AiTool = "codex" | CliProvider;
export type AiState = "checking" | "missing" | "signedOut" | "ready" | "error";

const isAiTool = (id: string): id is AiTool => id !== "pi" && id !== "opencode";
export const AI_TOOLS: readonly AiTool[] = PROVIDER_IDS.filter(isAiTool);
/** The programs with a card of their own for a person who has none of them yet. */
export const OFFERED: readonly AiTool[] = ["codex", "claude", "antigravity"];

/** The programs on this computer, or undefined until the check has answered. */
export function toolsHere(
  read: (tool: AiTool) => ProvidersRead,
  codex: CodexView,
): readonly AiTool[] | undefined {
  if (codex === "loading" || AI_TOOLS.some((tool) => read(tool) === "checking")) return undefined;
  return AI_TOOLS.filter((tool) =>
    tool === "codex"
      ? codexState(codex) !== "missing"
      : overviewOf(read(tool), tool).state !== "missing",
  );
}

/** The Codex account applications use, undefined for the person's own Codex, and its check. */
export function codexInUse({ codex, accounts }: Pick<ProvidersSectionProps, "codex" | "accounts">) {
  const account = accounts.list.find(({ id }) => id === accounts.inUse);
  const view = account === undefined ? codex : (accounts.views[account.id] ?? "loading");
  return { account, view };
}

export function codexState(codex: CodexView): AiState {
  const status = codexStatus(codex);
  if (status === "ready" || status === "missing" || status === "checking") return status;
  return status === "signedOut" ? status : "error";
}

export function cliState(read: ProvidersRead, tool: CliProvider, view: CliView): AiState {
  if (read === "checking") return "checking";
  const { state } = overviewOf(read, tool);
  if (state !== "found") return state;
  if (view !== "loading" && view.state === "missing") return "missing";
  const status = signInStatus(signInOf(view));
  // The set-up offers no program whose sign-in nobody could read.
  return status === "checking" || status === "ready" || status === "signedOut" ? status : "error";
}

/** The change that makes `cliModel` the agent. The level saved with that model stays with it. */
export function cliChoice({ cliModel: saved, cliEffort }: Settings, cliModel: string) {
  const change: SettingsChange = {
    cliModel,
    ...(cliModel === saved && cliEffort ? { cliEffort } : {}),
  };
  return change;
}

/** The agent the person already chose, which the set-up keeps unless they pick another. */
export function chosenAgent({ piModel, openCode, cliModel }: Settings): ProviderId | undefined {
  if (piModel !== undefined) return "pi";
  return openCode === undefined ? cliOf(cliModel) : "opencode";
}
