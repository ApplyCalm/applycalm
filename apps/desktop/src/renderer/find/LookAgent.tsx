// The one agent menu of Find jobs, in its box and where a look ended at a limit of its agent.
import { useTranslation } from "react-i18next";
import { defaultAgent } from "../../shared/fallback.ts";
import type { SettingsState } from "../use-settings.ts";
import type { PickPart } from "../workspace/AgentTraits.tsx";
import { SettingsAgentPicker } from "../workspace/SettingsAgentPicker.tsx";

interface LookAgentProps {
  readonly state: SettingsState;
  readonly onPick: PickPart;
}

export function LookAgent({ state, onPick }: LookAgentProps) {
  const { t } = useTranslation();
  return (
    <SettingsAgentPicker
      agent={defaultAgent(state.settings)}
      settings={state.settings}
      name={t("findJobs.agent")}
      applies={t("findJobs.agentApplies")}
      onPick={onPick}
    />
  );
}
