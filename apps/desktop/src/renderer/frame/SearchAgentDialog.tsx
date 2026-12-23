// The agent a job search's new applications start with, as T3 Code's project settings pick the
// model for new threads and go back to the default with a reset (T3_FEATURES §8).
import { Button, Dialog } from "@applycalm/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { SavedSearch } from "../../shared/searches.ts";
import type { Settings } from "../../shared/settings.ts";
import { isolated } from "../format.ts";
import { SettingsAgentPicker } from "../workspace/SettingsAgentPicker.tsx";

interface SearchAgentDialogProps {
  readonly search: SavedSearch;
  readonly settings: Settings;
  /** What takes the focus after. */
  readonly anchor: HTMLElement;
  readonly onClose: (event?: Event) => void;
}

export function SearchAgentDialog({ search, settings, anchor, onClose }: SearchAgentDialogProps) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const name = isolated(search.name);
  const follow = async () => {
    setFailed(false);
    try {
      await window.applycalm.dropSearchAgent(search.id);
    } catch (error) {
      console.error(error);
      setFailed(true);
    }
  };
  return (
    <Dialog
      open
      narrow
      focusAfter={{ current: anchor }}
      onClose={onClose}
      title={t("searches.agentTitle")}
      description={t("searches.agentIntro", { name })}
      footer={
        <>
          {search.ownAgent ? (
            <Button onClick={() => void follow()}>{t("searches.agentReset")}</Button>
          ) : null}
          <Button kind="main" onClick={(event) => onClose(event.nativeEvent)}>
            {t("searches.agentDone")}
          </Button>
        </>
      }
    >
      <div
        data-part="agent-field"
        className="flex min-h-10 items-center rounded-control border border-line-strong bg-surface p-1"
      >
        <SettingsAgentPicker
          agent={search.agent}
          settings={settings}
          applies={t("searches.agentApplies")}
          onPick={(change) => window.applycalm.pickSearchAgent({ search: search.id, ...change })}
        />
      </div>
      <p className="text-small text-ink-muted">
        {search.ownAgent ? t("searches.agentOwn") : t("searches.agentSettings")}
      </p>
      {failed ? (
        <p role="alert" className="text-small text-danger">
          {t("searches.failed", { name })}
        </p>
      ) : null}
    </Dialog>
  );
}
