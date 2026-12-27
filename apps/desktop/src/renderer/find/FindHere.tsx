// Find jobs here: the press that has ApplyCalm read the page on show, the card a site gets once
// before its first read, and why a page was not read (ARCHITECTURE §6.6).
import { JOBS_MAX } from "@applycalm/core/job-groups";
import { Button, Dialog, Icon, IconButton } from "@applycalm/ui";
import { CircleAlert, RotateCcw, SearchCheck, X } from "lucide-react";
import { type ReactNode, use, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { TabState } from "../../shared/browser.ts";
import { type ShownAgent, shownAgentOf, type StartsWith } from "../../shared/shown-agent.ts";
import { count, isolated } from "../format.ts";
import { CoveredContext } from "../frame/covered.ts";
import { useLocale } from "../i18n.ts";
import { ROW } from "../workspace/PointBar.tsx";
import { canSavePage } from "../workspace/save-page.ts";
import { FindHereContext, type Refusal, useFindHere } from "./find-here.ts";
import { lookHash } from "./find-route.ts";
import { recipientOf } from "./recipient.ts";

interface SiteCardProps {
  readonly site: string;
  readonly agent: StartsWith;
  /** Hears the AI the card named. */
  readonly onYes: (to: ShownAgent) => void;
  readonly onNo: () => void;
}

/** The card a site gets once: what is read there, who gets it and what the site may do. */
function SiteCard({ site, agent, onYes, onNo }: SiteCardProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const no = useRef<HTMLButtonElement>(null);
  const { name, vendor, byAccount } = recipientOf(t, agent);
  const unnamed = byAccount
    ? t("findJobs.site.codex", { name })
    : t("findJobs.site.settings", { name });
  return (
    <Dialog
      open
      narrow
      onClose={onNo}
      focusFirst={no}
      title={t("findJobs.site.title", { site: isolated(site) })}
      footer={
        <>
          <Button ref={no} onClick={onNo}>
            {t("findJobs.site.no")}
          </Button>
          <Button kind="main" icon={SearchCheck} onClick={() => onYes(shownAgentOf(agent))}>
            {t("findJobs.site.yes")}
          </Button>
        </>
      }
    >
      <p className="text-body">{t("findJobs.site.reads", { max: count(JOBS_MAX, locale) })}</p>
      <p className="text-body">
        {vendor === undefined ? unnamed : t("findJobs.site.vendor", { vendor, name })}
      </p>
      <p className="text-body">{t("findJobs.site.compared")}</p>
      <p className="text-body">{t("findJobs.site.limits")}</p>
      <p className="text-small text-ink-muted">{t("findJobs.site.once")}</p>
    </Dialog>
  );
}

/** Gives every browser of the app the one press, and shows a site's card over whatever page. */
export function FindHereProvider({
  agent,
  children,
}: {
  readonly agent: StartsWith;
  readonly children: ReactNode;
}) {
  const here = useFindHere();
  const covered = use(CoveredContext);
  const { asks, press, more, pressing, refusal, dismiss } = here;
  const value = useMemo(
    () => ({ press, more, pressing, refusal, dismiss }),
    [press, more, pressing, refusal, dismiss],
  );
  return (
    <FindHereContext value={value}>
      <CoveredContext value={covered || asks !== undefined}>{children}</CoveredContext>
      {asks === undefined || covered ? null : <SiteCard {...asks} agent={agent} />}
    </FindHereContext>
  );
}

interface ButtonProps {
  readonly state: TabState | undefined;
  /** Whether the toolbar also says who drives and gives control, which take more of its width. */
  readonly crowded: boolean;
}

/** The browser's Find jobs here. A toolbar with no room for its words shows its icon alone. */
export function FindHereButton({ state, crowded }: ButtonProps) {
  const { t } = useTranslation();
  const here = use(FindHereContext);
  if (here === undefined) return null;
  const open = canSavePage(state);
  const name = here.pressing ? t("findJobs.here.reading") : t("findJobs.here.press");
  return (
    <Button
      size="small"
      icon={SearchCheck}
      aria-label={name}
      title={open ? name : t("findJobs.here.needsPage")}
      data-part="find-here"
      disabled={!open || here.pressing}
      onClick={here.press}
    >
      <span className={crowded ? "@max-[64em]/toolbar:hidden" : "@max-[44em]/toolbar:hidden"}>
        {name}
      </span>
    </Button>
  );
}

function useRefusalWords(refusal: Refusal | undefined): string | undefined {
  const { t } = useTranslation();
  if (refusal === undefined) return undefined;
  if (refusal.kind === "busy") return t("findJobs.here.busy");
  if (refusal.kind === "failed") return t("findJobs.here.failed");
  const words = {
    noPage: t("findJobs.here.noPage"),
    otherPage: t("findJobs.here.otherPage"),
    private: t("findJobs.here.private"),
    signIn: t("findJobs.here.signIn"),
    agentAtWork: t("findJobs.here.agentAtWork"),
    unreadable: t("findJobs.here.unreadable"),
  };
  return words[refusal.why];
}

/** Whether the same press on the same page can come to more. */
const helpsAgain = (refusal: Refusal): boolean =>
  refusal.kind === "failed" ||
  (refusal.kind === "refused" && ["agentAtWork", "unreadable"].includes(refusal.why));

/** Under the toolbar: why the page was not read. */
export function FindHereRow() {
  const { t } = useTranslation();
  const here = use(FindHereContext);
  const refusal = here?.refusal;
  const says = useRefusalWords(refusal);
  if (here === undefined || says === undefined) return null;
  return (
    <div data-part="find-here-trouble" className={ROW}>
      <Icon icon={CircleAlert} className="me-1 text-attention" />
      <p role="alert" className="min-w-0 flex-1">
        {says}
      </p>
      {refusal?.kind === "busy" ? (
        <Button
          size="small"
          onClick={() => {
            here.dismiss();
            location.hash = lookHash(refusal.search);
          }}
        >
          {t("findJobs.here.busyOpen")}
        </Button>
      ) : null}
      {refusal !== undefined && helpsAgain(refusal) ? (
        <Button size="small" icon={RotateCcw} disabled={here.pressing} onClick={here.press}>
          {t("findJobs.tryAgain")}
        </Button>
      ) : null}
      <IconButton icon={X} name={t("findJobs.here.dismiss")} onClick={here.dismiss} />
    </div>
  );
}
