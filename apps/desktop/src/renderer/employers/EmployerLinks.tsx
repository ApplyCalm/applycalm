// The two ways to the followed employers: the button over the list of applications, with the
// number of new jobs, and "Follow this employer" on the record of an application.
import { Button } from "@applycalm/ui";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { FollowState } from "../../shared/scout.ts";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { latestReads } from "../latest.ts";
import { EMPLOYERS_ROUTE, useFollowed } from "./use-followed.ts";

const showEmployers = () => {
  location.hash = `#${EMPLOYERS_ROUTE}`;
};

export function EmployersButton() {
  const { t } = useTranslation();
  const locale = useLocale();
  const { followed } = useFollowed();
  const found =
    followed === undefined || "failed" in followed
      ? 0
      : followed.employers.reduce((sum, { jobs }) => sum + jobs.length, 0);
  return (
    <Button onClick={showEmployers}>
      {t("employers.title")}
      {found === 0 ? null : (
        <span className="font-normal text-ink-muted tabular-nums">
          {t("employers.newJobs", { number: count(found, locale) })}
        </span>
      )}
    </Button>
  );
}

type Known = FollowState | "unread";

async function readState(application: string): Promise<Known> {
  try {
    return await window.applycalm.followState(application);
  } catch (error) {
    // The record says it was not read. The cause goes to the developer console.
    console.error(error);
    return "unread";
  }
}

/** Whether the employer of `application` can be followed, read again when the list changes. */
export function useFollowState(application: string) {
  const [state, setState] = useState<Known>("none");
  const [reading, setReading] = useState(false);
  // How often the person's press read nothing either.
  const [failed, setFailed] = useState(0);
  const press = useRef<() => void>(undefined);
  useEffect(() => {
    let pressed = false;
    // The list can change while the person's press reads. The newer read is then its answer.
    const reads = latestReads((now: Known) => {
      const answers = Number(pressed);
      pressed = false;
      setState(now);
      setReading(false);
      setFailed((times) => (now === "unread" ? times + answers : 0));
    });
    const load = () => void reads.read(() => readState(application));
    press.current = () => {
      pressed = true;
      setReading(true);
      load();
    };
    load();
    const stop = window.applycalm.onFollowedChanged(load);
    return () => {
      reads.stop();
      stop();
    };
  }, [application]);
  return { state, reading, failed, again: () => press.current?.() };
}

function FollowTrouble({ words }: { readonly words: string }) {
  return (
    <p role="alert" className="text-small text-danger">
      {words}
    </p>
  );
}

interface FollowProps {
  readonly application: string;
  readonly follow: ReturnType<typeof useFollowState>;
  /** How the button looks: plain in a row of others, bordered where it stands alone. */
  readonly kind?: "plain" | "quiet";
}

/** Follows the employer of an application whose job is on a system with a public job list. */
export const FollowEmployer = ({ application }: Pick<FollowProps, "application">) => (
  <FollowButton application={application} follow={useFollowState(application)} />
);

export function FollowButton({ application, follow: known, kind = "plain" }: FollowProps) {
  const { t } = useTranslation();
  const { state, reading, failed: unread, again } = known;
  const words = t("employers.readFailed");
  const [failed, setFailed] = useState(false);
  // It speaks of a follow that can still be tried again.
  if (failed && state !== "open") setFailed(false);
  if (state === "none") return null;
  const follow = async () => {
    setFailed(false);
    try {
      await window.applycalm.followFrom(application);
    } catch (error) {
      console.error(error);
      setFailed(true);
    }
  };
  const presses = { open: follow, followed: showEmployers, unread: again };
  const names = {
    open: t("employers.followThis"),
    followed: t("employers.showFollowed"),
    unread: t("findJobs.tryAgain"),
  };
  // One button for all, so the keyboard stays on it when its words change.
  return (
    <>
      <div className={state === "unread" ? "flex basis-full items-center gap-2" : "contents"}>
        {state === "unread" ? (
          // A new line each time, so a screen reader says it again.
          <FollowTrouble
            key={unread}
            words={unread === 0 ? words : t("run.failedAgain", { words })}
          />
        ) : null}
        <Button
          kind={kind}
          size="small"
          aria-busy={reading}
          aria-disabled={reading}
          className="aria-disabled:text-line-strong aria-disabled:hover:bg-transparent"
          onClick={reading ? undefined : () => void presses[state]()}
        >
          {names[state]}
        </Button>
      </div>
      {failed ? <FollowTrouble words={t("employers.followFailed")} /> : null}
    </>
  );
}
