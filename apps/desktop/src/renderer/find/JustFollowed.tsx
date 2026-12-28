// The press on a row that follows the job's employer, and the line that says so with its undo.
import { Button, Icon, IconButton } from "@applycalm/ui";
import { Rss, Undo2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Look } from "../../shared/find-jobs.ts";
import { isolated } from "../format.ts";

interface Followed {
  readonly employer: string;
  /** The job whose row they pressed on. */
  readonly job: string;
  /** The company as its row names it, or empty. */
  readonly company: string;
}

/**
 * Follows the employer of a job of `look`, and gives the line that takes that back. The line's buttons
 * go at their press, so `toList` gives the keys to the job's row, or to the list.
 */
export function useFollow({ id: search, jobs }: Look, toList: (job?: string) => void) {
  const [last, setLast] = useState<Followed>();
  const [failed, setFailed] = useState(false);
  const run = (act: () => Promise<Followed | undefined>) => {
    setFailed(false);
    act().then(setLast, (error: unknown) => {
      window.reportError(error);
      setFailed(true);
    });
  };
  const follow = (job: string) =>
    run(async () => {
      const employer = await window.applycalm.followJob({ search, job });
      // One they followed before keeps that, so there is nothing to take back.
      if (employer === null) return undefined;
      return { employer, job, company: jobs.find(({ id }) => id === job)?.company ?? "" };
    });
  const undo = ({ employer, job }: Followed) =>
    run(async () => {
      await window.applycalm.stopFollowing(employer);
      toList(job);
      return undefined;
    });
  const says =
    last === undefined ? null : (
      <JustFollowed
        key={last.employer}
        company={last.company}
        onUndo={() => undo(last)}
        onDismiss={() => {
          setLast(undefined);
          toList();
        }}
      />
    );
  return { follow, says, failed, dismiss: () => setFailed(false) };
}

interface JustFollowedProps extends Pick<Followed, "company"> {
  readonly onUndo: () => void;
  readonly onDismiss: () => void;
}

function JustFollowed({ company, onUndo, onDismiss }: JustFollowedProps) {
  const { t } = useTranslation();
  const undo = useRef<HTMLDivElement>(null);
  // The button they pressed went from its row, and the keys would start at the top of the page.
  useEffect(() => undo.current?.querySelector("button")?.focus({ preventScroll: true }), []);
  const name = isolated(company);
  return (
    <div
      role="status"
      data-part="just-followed"
      className="flex shrink-0 items-start gap-3 border-t border-line bg-raised px-4 py-2"
    >
      <Icon icon={Rss} className="mt-2 text-ink-muted" />
      <p className="min-w-0 flex-1 py-1.5 text-small wrap-anywhere">
        {company === "" ? t("findFollowed.followedOne") : t("findFollowed.followed", { name })}
      </p>
      <div ref={undo} className="flex shrink-0 items-center gap-1">
        <Button
          size="small"
          icon={Undo2}
          pointing
          aria-label={t("findFollowed.undoNamed", { name })}
          onClick={onUndo}
        >
          {t("findAgain.undo")}
        </Button>
        <IconButton icon={X} name={t("findJobs.here.dismiss")} onClick={onDismiss} />
      </div>
    </div>
  );
}
