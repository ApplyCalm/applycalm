import { useState } from "react";
import { useTranslation } from "react-i18next";
import { defaultAgent } from "../../shared/fallback.ts";
import type { SettingsState } from "../use-settings.ts";
import type { PickPart } from "../workspace/AgentTraits.tsx";
import { pickNewAgent } from "../workspace/kept-pick.ts";
import { SettingsAgentPicker } from "../workspace/SettingsAgentPicker.tsx";

/** Keeps the agent the person picks for the import, and tells while a pick is on its way. */
export function useImportPick(state: SettingsState) {
  const [saving, count] = useState(0);
  const onPick: PickPart = async (change) => {
    count((now) => now + 1);
    try {
      return (await pickNewAgent(state, defaultAgent, change)) !== null;
    } finally {
      count((now) => now - 1);
    }
  };
  return { saving: saving > 0, onPick };
}

interface ImportAgentProps {
  readonly state: SettingsState;
  readonly onPick: PickPart;
  /** What it does on another page than the import's, and what a pick there means. */
  readonly name?: string;
  readonly applies?: string;
}

/** The agent that reads the CVs, which the person can change before they press Read my CVs. */
export function ImportAgent({ state, onPick, ...own }: ImportAgentProps) {
  const { t } = useTranslation();
  const { name = t("import.agent"), applies = t("import.agentApplies") } = own;
  return (
    <div data-part="agent-field" className="flex flex-col gap-2">
      {/* The picker's own button says the same to a screen reader. */}
      <p aria-hidden="true" className="text-small font-medium">
        {name}
      </p>
      <SettingsAgentPicker
        agent={defaultAgent(state.settings)}
        settings={state.settings}
        name={name}
        applies={applies}
        onPick={onPick}
      />
    </div>
  );
}
