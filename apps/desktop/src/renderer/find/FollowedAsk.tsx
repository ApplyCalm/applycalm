// The list of followed employers' jobs: its Look again, which asks whose new jobs to compare, and the
// line that says how many wait.
import { Button } from "@applycalm/ui";
import { Scale } from "lucide-react";
import { type ReactNode, use, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { type Look, lookWorks } from "../../shared/find-jobs.ts";
import type { StartsWith } from "../../shared/shown-agent.ts";
import { useFollowed } from "../employers/use-followed.ts";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { asksWhose, FollowedAskContext, waitingJobs } from "./followed-ask.ts";
import { FollowedDialog } from "./FollowedDialog.tsx";

interface FollowedAskProps {
  readonly look: Look;
  readonly agent: StartsWith;
  /** Hides the browser's page while the question is open. */
  readonly cover: (covered: boolean) => void;
  readonly children: ReactNode;
}

/** Gives the parts of a list the question about followed employers, where the list is theirs. */
export function FollowedAsk({ look, agent, cover, children }: FollowedAskProps) {
  const [open, setOpen] = useState(false);
  const ask = useCallback(() => setOpen(true), []);
  const asks = asksWhose(look, waitingJobs(useFollowed().followed));
  useEffect(() => {
    if (!open) return undefined;
    cover(true);
    return () => cover(false);
  }, [open, cover]);
  return (
    <FollowedAskContext value={asks ? ask : undefined}>
      {children}
      {open ? <FollowedDialog look={look} agent={agent} onClose={() => setOpen(false)} /> : null}
    </FollowedAskContext>
  );
}

/** How many new jobs of followed employers the list has not, with the press that adds them. */
export function FollowedWait({ look }: { readonly look: Look }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const ask = use(FollowedAskContext);
  const waiting = waitingJobs(useFollowed().followed);
  if (ask === undefined || waiting === 0 || lookWorks(look)) return null;
  return (
    <div data-part="followed-wait" className="flex items-start justify-between gap-3">
      {/* Words of two lines begin level with the button beside them. */}
      <p role="status" className="min-w-0 py-1.5 text-small wrap-anywhere">
        {t("findFollowed.wait", { count: waiting, n: count(waiting, locale) })}
      </p>
      <Button size="small" icon={Scale} aria-haspopup="dialog" onClick={ask}>
        {t("findFollowed.press")}
      </Button>
    </div>
  );
}
