// The press on a row that follows the job's employer, and the line that says so with its undo.
import { Button, Icon, IconButton } from "@applycalm/ui";
import { Rss, Undo2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Look } from "../../shared/find-jobs.ts";
import { EMPLOYERS_ROUTE } from "../employers/use-followed.ts";
import { isolated } from "../format.ts";
import { PageLink } from "../workspace/PageLink.tsx";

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
  const [last, showLast] = useState<Followed>();
  const now = useRef<Followed>(undefined);
  const setLast = (next: Followed | undefined) => {
    now.current = next;
    showLast(next);
  };
  const [failed, setFailed] = useState<"follow" | "undo">();
  const run = (what: "follow" | "undo", act: () => Promise<void>) => {
    setFailed(undefined);
    act().catch((error: unknown) => {
      window.reportError(error);
      setFailed(what);
    });
  };
  const follow = (job: string) =>
    run("follow", async () => {
      const employer = await window.applycalm.followJob({ search, job });
      // They followed it before, or with the press right before this one, whose undo stays.
      if (employer === null) return;
      setLast({ employer, job, company: jobs.find(({ id }) => id === job)?.company ?? "" });
    });
  const undo = (line: Followed) =>
    run("undo", async () => {
      await window.applycalm.stopFollowing(line.employer);
      // They closed the line meanwhile, or it is about another employer by now.
      if (now.current !== line) return;
      setLast(undefined);
      toList(line.job);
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
  return { follow, says, failed, dismiss: () => setFailed(undefined) };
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
      <div className="flex min-w-0 flex-1 flex-col gap-2 py-1.5">
        <p className="text-small wrap-anywhere">
          {company === "" ? t("findFollowed.followedOne") : t("findFollowed.followed", { name })}
        </p>
        <PageLink to={EMPLOYERS_ROUTE} words={t("employers.title")} />
      </div>
      <div ref={undo} className="flex shrink-0 items-center gap-1">
        <Button
          size="small"
          icon={Undo2}
          pointing
          aria-label={
            company === "" ? t("findFollowed.undoOne") : t("findFollowed.undoNamed", { name })
          }
          onClick={onUndo}
        >
          {t("findAgain.undo")}
        </Button>
        <IconButton icon={X} name={t("findJobs.here.dismiss")} onClick={onDismiss} />
      </div>
    </div>
  );
}
