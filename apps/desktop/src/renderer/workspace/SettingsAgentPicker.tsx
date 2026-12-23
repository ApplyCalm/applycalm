import type { Agent } from "../../shared/job.ts";
import { type CodexAccount, colourOf, type Settings } from "../../shared/settings.ts";
import { readCatalog } from "../settings/providers/use-codex-accounts.ts";
import { isSettings } from "../settings/sections.ts";
import { AgentPicker } from "./AgentPicker.tsx";
import type { PickPart } from "./AgentTraits.tsx";

const NO_ACCOUNTS: readonly CodexAccount[] = [];

interface SettingsAgentPickerProps {
  readonly agent: Agent;
  readonly settings: Settings;
  readonly onPick: PickPart;
  /** What a pick applies to, or nothing for the next turn of an application. */
  readonly applies?: string;
}

/** The agent picker with the accounts and providers Settings has. */
export function SettingsAgentPicker({ agent, settings, ...rest }: SettingsAgentPickerProps) {
  return (
    <AgentPicker
      settingsOpen={isSettings(location.hash.slice(1))}
      agent={agent}
      piInPicker={settings.piInPicker}
      directInPicker={settings.directInPicker}
      offMenu={settings.offMenu}
      piModel={settings.piModel}
      directModel={settings.openCode?.source === "direct" ? settings.openCode.model : undefined}
      cliModel={settings.cliModel}
      accounts={settings.codexAccounts ?? NO_ACCOUNTS}
      ownColour={colourOf(settings.ownCodex)}
      readCatalog={readCatalog}
      {...rest}
    />
  );
}
