// What the record offers to do with its application's place in the sidebar, and with the application.
import { Button } from "@applycalm/ui";
import { use, useState } from "react";
import { useTranslation } from "react-i18next";
import { FollowEmployer } from "../employers/EmployerLinks.tsx";
import { AskJob, type NamedJob, useSaveJob } from "../frame/job-changes.tsx";
import { fork } from "../frame/job-saves.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import { OFF, useAction } from "../workspace/use-action.ts";
import type { FollowUpActions } from "./FollowUp.tsx";
import { JobSearchPicker, type SearchMoves } from "./JobSearchPicker.tsx";
import { SnoozePicker } from "./SnoozePicker.tsx";

export interface ThreadActions {
  readonly pinned: boolean;
  readonly snoozed: boolean;
  /** Whether the application is settled, or undefined for one that is not at work. */
  readonly settled: boolean | undefined;
  /** Whether it rests in Settled or is out of work, so there is nothing to snooze. */
  readonly rests: boolean;
  readonly onTogglePin: () => void;
  /** Why the person can't make a second application for the same job, if so. */
  readonly noCopy: string | undefined;
  /** Snoozes until this moment, or ends the snooze with null. */
  readonly onSnooze: (until: string | null) => void;
  readonly onSettle: (settled: boolean) => void;
  /** Its follow-up reminder, or undefined for an application that is not Applied. */
  readonly followUp: FollowUpActions | undefined;
  /** Where it may move, or undefined while the person has no job search. */
  readonly search: SearchMoves | undefined;
}

/** Asks before it deletes the application, whose record then closes. */
function DeleteButton({ job }: { readonly job: NamedJob }) {
  const { t } = useTranslation();
  const [asked, setAsked] = useState(false);
  return (
    <>
      <Button kind="plain" size="small" aria-haspopup="dialog" onClick={() => setAsked(true)}>
        {t("commands.delete")}
      </Button>
      {asked ? <AskJob job={job} kind="delete" onClose={() => setAsked(false)} /> : null}
    </>
  );
}

/** Makes a second application for the same job and opens it, or says why it can't. */
function ForkButton({ job, off }: { readonly job: NamedJob; readonly off: string | undefined }) {
  const { t } = useTranslation();
  const address = use(PageAddressContext);
  const save = useSaveJob();
  const { busy, run } = useAction(() => undefined);
  return (
    <Button
      kind="plain"
      size="small"
      title={off}
      aria-description={off}
      aria-disabled={busy || off !== undefined}
      className={OFF}
      onClick={() => {
        if (off === undefined) void run(() => save(job, "copied", () => fork(job, address)));
      }}
    >
      {t("fork.make")}
    </Button>
  );
}

/** Pin, Settle, Snooze, Try another CV, the job search and Delete, as the sidebar's row menu offers them. */
export function Organize({
  job,
  actions,
}: {
  readonly job: NamedJob;
  readonly actions: ThreadActions;
}) {
  const { t } = useTranslation();
  const { pinned, snoozed, settled, rests, onTogglePin, onSnooze, onSettle } = actions;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button kind="plain" size="small" onClick={onTogglePin}>
        {pinned ? t("record.unpin") : t("record.pin")}
      </Button>
      {settled === undefined ? null : (
        <Button kind="plain" size="small" onClick={() => onSettle(!settled)}>
          {settled ? t("record.unsettle") : t("record.settle")}
        </Button>
      )}
      {rests ? null : snoozed ? (
        <Button kind="plain" size="small" onClick={() => onSnooze(null)}>
          {t("record.unsnooze")}
        </Button>
      ) : (
        <SnoozePicker onSnooze={onSnooze} />
      )}
      <ForkButton job={job} off={actions.noCopy} />
      {actions.search === undefined ? null : <JobSearchPicker moves={actions.search} />}
      <FollowEmployer application={job.id} />
      <DeleteButton job={job} />
    </div>
  );
}
