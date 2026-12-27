// The two ways to the followed employers: the button over the list of applications, with the
// number of new jobs, and "Follow this employer" on the record of an application.
import { Button } from "@applycalm/ui";
import { useEffect, useState } from "react";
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

/** Whether the employer of `application` can be followed, read again when the list changes. */
function useFollowState(application: string): FollowState {
  const [state, setState] = useState<FollowState>("none");
  useEffect(() => {
    const reads = latestReads(setState);
    const load = () => {
      reads.read(() => window.applycalm.followState(application)).catch(console.error);
    };
    load();
    const stop = window.applycalm.onFollowedChanged(load);
    return () => {
      reads.stop();
      stop();
    };
  }, [application]);
  return state;
}

/** Follows the employer of an application whose job is on a system with a public job list. */
export function FollowEmployer({ application }: { readonly application: string }) {
  const { t } = useTranslation();
  const state = useFollowState(application);
  const [failed, setFailed] = useState(false);
  if (state === "none") return null;
  const followed = state === "followed";
  const follow = async () => {
    setFailed(false);
    try {
      await window.applycalm.followFrom(application);
    } catch (error) {
      console.error(error);
      setFailed(true);
    }
  };
  // One button for both, so the keyboard stays on it when its words change.
  return (
    <>
      <Button
        kind="plain"
        size="small"
        onClick={() => {
          if (followed) showEmployers();
          else void follow();
        }}
      >
        {followed ? t("employers.showFollowed") : t("employers.followThis")}
      </Button>
      {failed ? (
        <p role="alert" className="text-small text-danger">
          {t("employers.followFailed")}
        </p>
      ) : null}
    </>
  );
}
