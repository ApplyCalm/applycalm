import { useTranslation } from "react-i18next";
import { defaultAgent } from "../../shared/fallback.ts";
import type { SettingsState } from "../use-settings.ts";
import { pickNewAgent } from "../workspace/kept-pick.ts";
import { SettingsAgentPicker } from "../workspace/SettingsAgentPicker.tsx";

/** The agent that reads the CVs, which the person can change before they press Read my CVs. */
export function ImportAgent({ state }: { readonly state: SettingsState }) {
  const { t } = useTranslation();
  const agent = defaultAgent(state.settings);
  return (
    <div data-part="agent-field" className="flex flex-col gap-2">
      {/* The picker's own button says the same to a screen reader. */}
      <p aria-hidden="true" className="text-small font-medium">
        {t("import.agent")}
      </p>
      <SettingsAgentPicker
        agent={agent}
        settings={state.settings}
        name={t("import.agent")}
        applies={t("import.agentApplies")}
        onPick={async (change) => (await pickNewAgent(state, agent, change)) !== null}
      />
    </div>
  );
}
