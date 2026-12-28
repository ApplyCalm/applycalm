// Who gets what the person sends, before each send of a CV built with the agent. The first one has the
// agent menu and the note on training, as Add CVs has. A later one says it in a line, with Change.
import { Button } from "@applycalm/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ImportAgent, type useImportPick } from "../cv-import/ImportAgent.tsx";
import { recipientOf } from "../find/recipient.ts";
import type { SettingsState } from "../use-settings.ts";
import { TrainingNote } from "../workspace/TrainingNote.tsx";

interface WhoGetsProps {
  readonly state: SettingsState;
  readonly pick: ReturnType<typeof useImportPick>;
  /** The person has not sent anything for this CV yet. */
  readonly first?: boolean;
  /** The agent ran and failed, so another one may help. */
  readonly failed?: boolean;
}

export function WhoGets({ state, pick, first = false, failed = false }: WhoGetsProps) {
  const { t } = useTranslation();
  const [changing, setChanging] = useState(false);
  const { settings } = state;
  const { name, vendor, byAccount } = recipientOf(t, settings);
  if (!first && !failed && !changing)
    return (
      <div data-part="who-gets" className="flex items-center gap-2">
        <p className="min-w-0 text-small text-pretty text-ink-muted">
          {vendor === undefined
            ? t("cvBuild.goes.account", { name })
            : t("cvBuild.goes.vendor", { vendor, name })}
        </p>
        <Button
          size="small"
          aria-label={t("cvBuild.changeAgent")}
          onClick={() => setChanging(true)}
        >
          {t("cvBuild.change")}
        </Button>
      </div>
    );
  return (
    <>
      <ImportAgent
        state={state}
        onPick={pick.onPick}
        name={t("cvBuild.agent")}
        applies={t("cvBuild.agentApplies")}
      />
      {first && byAccount ? (
        <TrainingNote open={() => window.applycalm.openDataControls()} />
      ) : null}
    </>
  );
}
