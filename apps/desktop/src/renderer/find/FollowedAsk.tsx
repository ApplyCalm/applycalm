// The list of followed employers' jobs: its press for more, which asks whose new jobs to compare, and
// the line that says how many wait.
import { Button } from "@applycalm/ui";
import { Scale } from "lucide-react";
import { type ReactNode, use, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { type Look, lookWorks } from "../../shared/find-jobs.ts";
import type { StartsWith } from "../../shared/shown-agent.ts";
import { useFollowed } from "../employers/use-followed.ts";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { asksAnew, FindHereContext } from "./find-here.ts";
import { asksWhose, FollowedAskContext, waitingJobs } from "./followed-ask.ts";
import { FollowedDialog } from "./FollowedDialog.tsx";
import { canLookAgain } from "./page-list.ts";

interface FollowedAskProps {
  readonly look: Look;
  readonly agent: StartsWith;
  /** Hides the browser's page while the question is open. */
  readonly cover: (covered: boolean) => void;
  readonly children: ReactNode;
}

/** Gives the parts of a list the question about followed employers, where the list is theirs. */
export function FollowedAsk({ look, agent, cover, children }: FollowedAskProps) {
  const [pressed, setPressed] = useState(false);
  const here = use(FindHereContext);
  const named = look.follows ? asksAnew(here?.refusal) : undefined;
  const isOpen = pressed || named !== undefined;
  const pages = canLookAgain(look);
  const asks = asksWhose({ follows: look.follows, pages }, waitingJobs(useFollowed().followed));
  const question = useMemo(
    () => (asks ? { pages, open: () => setPressed(true) } : undefined),
    [asks, pages],
  );
  useEffect(() => {
    if (!isOpen) return undefined;
    cover(true);
    return () => cover(false);
  }, [isOpen, cover]);
  return (
    <FollowedAskContext value={question}>
      {children}
      {isOpen ? (
        <FollowedDialog
          list={{ id: look.id, pages }}
          agent={agent}
          named={named}
          onClose={() => {
            setPressed(false);
            if (named !== undefined) here?.dismiss();
          }}
        />
      ) : null}
    </FollowedAskContext>
  );
}

/** How many new jobs of followed employers the list has not, with the press that adds them. */
export function FollowedWait({ look }: { readonly look: Look }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const question = use(FollowedAskContext);
  const waiting = waitingJobs(useFollowed().followed) ?? 0;
  const opens = use(FindHereContext)?.pressing === true;
  if (question === undefined || waiting === 0 || lookWorks(look)) return null;
  return (
    <div data-part="followed-wait" className="flex items-start justify-between gap-3">
      {/* Words of two lines begin level with the button beside them. */}
      <p role="status" className="min-w-0 py-1.5 text-small wrap-anywhere">
        {t("findFollowed.wait", { count: waiting, n: count(waiting, locale) })}
      </p>
      <Button
        size="small"
        icon={Scale}
        aria-haspopup="dialog"
        title={opens ? t("findPages.waitsOpening") : undefined}
        disabled={opens}
        onClick={question.open}
      >
        {t("findFollowed.press")}
      </Button>
    </div>
  );
}
