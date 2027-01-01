// The press on a row that follows the job's employer, and the line that says so with its undo.
import { Rss } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Look } from "../../shared/find-jobs.ts";
import { EMPLOYERS_ROUTE } from "../employers/use-followed.ts";
import { isolated } from "../format.ts";
import { PageLink } from "../workspace/PageLink.tsx";
import { JustDone, type UndoActions } from "./JustRefused.tsx";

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

function JustFollowed({ company, ...actions }: Pick<Followed, "company"> & UndoActions) {
  const { t } = useTranslation();
  const name = isolated(company);
  return (
    <JustDone
      part="just-followed"
      icon={Rss}
      undoes={company === "" ? t("findFollowed.undoOne") : t("findFollowed.undoNamed", { name })}
      {...actions}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-2 py-1.5">
        <p className="text-small wrap-anywhere">
          {company === "" ? t("findFollowed.followedOne") : t("findFollowed.followed", { name })}
        </p>
        <PageLink to={EMPLOYERS_ROUTE} words={t("employers.title")} />
      </div>
    </JustDone>
  );
}
