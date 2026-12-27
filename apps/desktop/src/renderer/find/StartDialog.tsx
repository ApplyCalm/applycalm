// The one yes to every chosen job (screen 3 of the approved design). Each application still asks
// about its employer's address and its CV before anything is typed.
import { Button, CheckboxField, Dialog } from "@applycalm/ui";
import { Play } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { FoundJob, StartChosen } from "../../shared/find-jobs.ts";
import { shownAgentOf, type StartsWith } from "../../shared/shown-agent.ts";
import { count, isolated } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { recipientOf } from "./recipient.ts";

interface StartDialogProps {
  readonly search: string;
  readonly jobs: readonly FoundJob[];
  /** The agent a new application of this search starts with. */
  readonly agent: StartsWith;
  readonly onClose: () => void;
  /** Hears how many applications the yes made. */
  readonly onStarted: (made: number) => void;
}

/** The press that starts the chosen jobs, once at a time. */
function useStart(chosen: StartChosen, onStarted: StartDialogProps["onStarted"]) {
  const [starting, setStarting] = useState(false);
  const [trouble, setTrouble] = useState<"failed" | "agentChanged">();
  const start = async () => {
    setStarting(true);
    setTrouble(undefined);
    try {
      const result = await window.applycalm.startChosen(chosen);
      if (result.kind === "started") return onStarted(result.count);
      setTrouble(result.kind);
    } catch (error) {
      window.reportError(error);
      setTrouble("failed");
    }
    setStarting(false);
  };
  return { starting, trouble, start };
}

export function StartDialog({ search, jobs, agent, onClose, onStarted }: StartDialogProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const cancel = useRef<HTMLButtonElement>(null);
  const [goOn, setGoOn] = useState(false);
  const { name, vendor, byAccount } = recipientOf(t, agent);
  const unnamed = byAccount
    ? t("findJobs.start.codex", { name })
    : t("findJobs.start.settings", { name });
  const chosen = { search, jobs: jobs.map(({ id }) => id), goOn, to: shownAgentOf(agent) };
  const { starting, trouble, start } = useStart(chosen, onStarted);
  return (
    <Dialog
      open
      narrow
      onClose={() => {
        if (!starting) onClose();
      }}
      focusFirst={cancel}
      title={t("findJobs.start.title", { count: jobs.length, n: count(jobs.length, locale) })}
      footer={
        <>
          <Button ref={cancel} disabled={starting} onClick={onClose}>
            {t("findJobs.start.cancel")}
          </Button>
          <Button kind="main" icon={Play} pointing disabled={starting} onClick={() => void start()}>
            {t("findJobs.start.yes")}
          </Button>
        </>
      }
    >
      <ul className="flex list-disc flex-col gap-1 ps-5 text-body">
        {jobs.map(({ id, title, company }) => (
          <li key={id} className="wrap-anywhere">
            {company === ""
              ? isolated(title)
              : t("findJobs.start.one", { title: isolated(title), company: isolated(company) })}
          </li>
        ))}
      </ul>
      <p className="text-body">{t("findJobs.start.each")}</p>
      <CheckboxField
        label={t("findJobs.start.goOn")}
        checked={goOn}
        disabled={starting}
        onCheckedChange={setGoOn}
      />
      <p className="text-small text-ink-muted">
        {vendor === undefined ? unnamed : t("findJobs.start.vendor", { vendor, name })}
      </p>
      <p className="text-small text-ink-muted">{t("findJobs.start.submit")}</p>
      <p role="alert" className="text-small text-danger empty:hidden">
        {trouble === "failed" ? t("findJobs.start.failed") : null}
        {trouble === "agentChanged" ? t("findJobs.start.agentChanged") : null}
      </p>
    </Dialog>
  );
}
