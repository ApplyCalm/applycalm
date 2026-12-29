// The agent a job search's new applications start with, as T3 Code's project settings pick the
// model for new threads and go back to the default with a reset (T3_FEATURES §8).
import { Button, Dialog } from "@applycalm/ui";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Agent } from "../../shared/job.ts";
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

/** The two ways to change the agent of `search`, and whether the reset is known to have failed. */
function useSearchAgent({ id }: SavedSearch) {
  const [failed, setFailed] = useState(false);
  // A failed reset is told until another reset begins or a pick made since is kept.
  const reset = useRef(0);
  const follow = async () => {
    reset.current += 1;
    const mine = reset.current;
    setFailed(false);
    try {
      await window.applycalm.dropSearchAgent(id);
    } catch (error) {
      console.error(error);
      if (reset.current === mine) setFailed(true);
    }
  };
  const pick = async (change: Partial<Agent>) => {
    const before = reset.current;
    const kept = await window.applycalm.pickSearchAgent({ search: id, ...change });
    if (kept && reset.current === before) {
      // The person chose another agent, so whether that reset failed no longer matters.
      reset.current += 1;
      setFailed(false);
    }
    return kept;
  };
  return { failed, follow, pick };
}

export function SearchAgentDialog({ search, settings, anchor, onClose }: SearchAgentDialogProps) {
  const { t } = useTranslation();
  const { failed, follow, pick } = useSearchAgent(search);
  const name = isolated(search.name);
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
      <div data-part="agent-field" className="flex">
        <SettingsAgentPicker
          agent={search.agent}
          settings={settings}
          applies={t("searches.agentApplies")}
          onPick={pick}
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
