// Find jobs here: the press that has ApplyCalm read the page on show, and why a page was not read
// (ARCHITECTURE §6.6). The card a site gets before its first read is SiteCard.tsx.
import { Button, Icon, IconButton, type PickerGroup } from "@applycalm/ui";
import { CircleAlert, ExternalLink, RotateCcw, SearchCheck, X } from "lucide-react";
import { type ReactNode, use, useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { TabState } from "../../shared/browser.ts";
import type { StartsWith } from "../../shared/shown-agent.ts";
import { useFrameData } from "../frame/frame-data.ts";
import { PageLink } from "../workspace/PageLink.tsx";
import { ROW } from "../workspace/PointBar.tsx";
import { canSavePage } from "../workspace/save-page.ts";
import { asksAnew, FindHereContext, pressNow, type Refusal, useFindHere } from "./find-here.ts";
import { lookHash } from "./find-route.ts";

/** Gives every browser of the app the one press, and the pane beside it the card of a site. */
export function FindHereProvider({
  agent,
  children,
}: {
  readonly agent: StartsWith;
  readonly children: ReactNode;
}) {
  const here = useFindHere();
  const { asks, press, more, openList, lookAt, lookAgain, retry, dismiss } = here;
  const { pressing, opening, again, refusal } = here;
  const value = useMemo(() => {
    const presses = { press, more, openList, lookAt, lookAgain, retry, dismiss };
    return { ...presses, pressing, opening, again, refusal, asks, agent };
  }, [
    press,
    more,
    openList,
    lookAt,
    lookAgain,
    retry,
    dismiss,
    pressing,
    opening,
    again,
    refusal,
    asks,
    agent,
  ]);
  return <FindHereContext value={value}>{children}</FindHereContext>;
}

interface PressProps {
  readonly state: TabState | undefined;
  /** The search whose list the page stands beside, if any. */
  readonly list: string | undefined;
}

/** What the press does now, and its words: the button of the toolbar and of the steps share them. */
function usePress({ state, list }: PressProps) {
  const { t } = useTranslation();
  const here = use(FindHereContext);
  const { searches } = useFrameData();
  if (here === undefined) return undefined;
  const now = pressNow({
    page: canSavePage(state),
    pressing: here.pressing,
    now: searches?.find(({ id }) => id === list)?.look?.now,
  });
  const words = {
    ready: t("findJobs.here.press"),
    noPage: t("findJobs.here.press"),
    reading: t("findJobs.here.reading"),
    comparing: t("findJobs.here.comparing"),
    searching: t("findPages.searchingNow"),
  };
  const title = now === "noPage" ? t("findJobs.here.needsPage") : words[now];
  return { name: words[now], title, disabled: now !== "ready", onClick: here.press };
}

interface FindHereProps extends PressProps {
  /** Whether the bar also says who drives an application's page and gives control. */
  readonly crowded: boolean;
}

/**
 * The browser's Find jobs here. A toolbar with no room for its words shows its icon alone, and a
 * crowded one leaves it to the More menu.
 */
export function FindHereButton({ state, list, crowded }: FindHereProps) {
  const press = usePress({ state, list });
  if (press === undefined) return null;
  const { name, ...rest } = press;
  return (
    <Button
      size="small"
      icon={SearchCheck}
      aria-label={name}
      data-part="find-here"
      className={crowded ? "@max-[64em]/toolbar:hidden" : ""}
      {...rest}
    >
      <span
        className={list === undefined ? "@max-[64em]/toolbar:hidden" : "@max-[44em]/toolbar:hidden"}
      >
        {name}
      </span>
    </Button>
  );
}

/** The same press in the browser's More menu, while a page can be read. */
export function useFindInMenu(props: PressProps): readonly PickerGroup[] {
  const press = usePress(props);
  if (press === undefined || press.disabled) return [];
  const choices = [{ value: "find-jobs", label: press.name }];
  return [{ choices, selected: null, onPick: press.onClick }];
}

/** The same button in the steps that lead to it. */
export function FindHereStep(props: PressProps) {
  const press = usePress(props);
  if (press === undefined) return null;
  const { name, ...rest } = press;
  return (
    <Button size="small" icon={SearchCheck} className="mt-2" {...rest}>
      {name}
    </Button>
  );
}

function useRefusalWords(refusal: Refusal | undefined): string | undefined {
  const { t } = useTranslation();
  if (refusal === undefined) return undefined;
  if (refusal.kind === "busy") return t("findJobs.here.busy");
  if (refusal.kind === "failed") return t("findJobs.here.failed");
  if (refusal.kind === "openFailed") return t("findJobs.look.openFailed");
  // They stopped it themselves, or its question comes again and says so.
  if (refusal.why === "cancelled" || asksAnew(refusal) !== undefined) return undefined;
  const words = {
    noPage: t("findJobs.here.noPage"),
    otherPage: t("findJobs.here.otherPage"),
    private: t("findJobs.here.private"),
    keptOff: t("findJobs.here.keptOff"),
    signIn: t("findJobs.here.signIn"),
    agentAtWork: t("findJobs.here.agentAtWork"),
    unreadable: t("findJobs.here.unreadable"),
    noTab: t("findPages.noTab"),
    notOpened: t("findPages.notOpened"),
    away: refusal.again ? t("findAgain.away") : t("findPages.away"),
    noWords: t("findPages.noWords"),
    agentChanged: t("findPages.agentChanged"),
    nothingNew: t("findFollowed.nothingNew"),
  };
  return words[refusal.why];
}

/** Whether the same press on the same page can come to more. */
const helpsAgain = (refusal: Refusal): boolean =>
  refusal.kind === "failed" ||
  refusal.kind === "openFailed" ||
  (refusal.kind === "refused" &&
    ((refusal.why === "away" && refusal.again === true) ||
      ["agentAtWork", "unreadable", "notOpened", "noTab"].includes(refusal.why)));

/** Under the toolbar: why the page was not read. */
export function FindHereRow() {
  const { t } = useTranslation();
  const here = use(FindHereContext);
  const refusal = here?.refusal;
  const says = useRefusalWords(refusal);
  if (here === undefined || says === undefined) return null;
  return (
    <div data-part="find-here-trouble" className={ROW}>
      {/* Words of two lines begin level with the button beside them. */}
      <Icon icon={CircleAlert} className="me-1 mt-2 self-start text-attention" />
      <p role="alert" className="min-w-0 flex-1 self-start py-1.5">
        {says}
      </p>
      {refusal?.kind === "busy" ? (
        <Button
          size="small"
          className="self-start"
          onClick={() => {
            here.dismiss();
            location.hash = lookHash(refusal.search);
          }}
        >
          {t("findJobs.here.busyOpen")}
        </Button>
      ) : null}
      {refusal?.kind === "refused" && (refusal.why === "private" || refusal.why === "keptOff") ? (
        <span className="flex shrink-0 flex-col items-end gap-1 self-start">
          <PageLink to="workspace/new" words={t("findJobs.here.one")} />
          {refusal.why === "keptOff" ? (
            <PageLink to="settings/browser/organization" words={t("findJobs.here.keptOffSites")} />
          ) : null}
        </span>
      ) : null}
      {refusal?.kind === "refused" && refusal.why === "otherPage" ? (
        <Button size="small" icon={ExternalLink} className="self-start" onClick={here.openList}>
          {t("findJobs.look.page")}
        </Button>
      ) : null}
      {refusal !== undefined && helpsAgain(refusal) ? (
        <Button
          size="small"
          icon={RotateCcw}
          className="self-start"
          disabled={here.pressing}
          onClick={here.retry}
        >
          {t("findJobs.tryAgain")}
        </Button>
      ) : null}
      <IconButton icon={X} name={t("findJobs.here.dismiss")} onClick={here.dismiss} />
    </div>
  );
}
