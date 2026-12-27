import { useTranslation } from "react-i18next";
import type { PickedAgent } from "../../shared/job.ts";
import type { Settings } from "../../shared/settings.ts";
import { readCatalog } from "../settings/providers/use-codex-accounts.ts";
import { AgentPicker } from "./AgentPicker.tsx";
import type { PickPart } from "./AgentTraits.tsx";
import { settingsModels } from "./settings-models.ts";

interface SettingsAgentPickerProps {
  readonly agent: PickedAgent;
  readonly settings: Settings;
  readonly onPick: PickPart;
  /** What a pick applies to, or nothing for the next turn of an application. */
  readonly applies?: string;
  /** The same for the message box of a new application. */
  readonly starts?: string;
  /** Whether new applications start with a pick here, so the model in use can be picked for them. */
  readonly sticky?: boolean;
  /** The provider to open the menu at, once, and what then forgets it. */
  readonly opensAt?: string | undefined;
  readonly onOpened?: () => void;
  /** Whether Settings covers the picker, which then reads nothing. Omitted, the address tells. */
  readonly settingsOpen?: boolean;
  /** For a setting that can name no agent: the button's words then, or null while it names one. */
  readonly none?: string | null;
  /** What the setting is called, where the picker stands for more than an application's agent. */
  readonly name?: string;
  /** The model's name, where the button names it before its account. */
  readonly modelFirst?: string;
}

/** The agent picker with the accounts and providers Settings has. */
export function SettingsAgentPicker({
  agent,
  settings,
  sticky,
  ...rest
}: SettingsAgentPickerProps) {
  const { t } = useTranslation();
  const gone = agent.removed ? t("composer.removedAccount") : undefined;
  return (
    <AgentPicker
      {...settingsModels(agent, settings, sticky)}
      readCatalog={readCatalog}
      gone={gone}
      {...rest}
    />
  );
}
