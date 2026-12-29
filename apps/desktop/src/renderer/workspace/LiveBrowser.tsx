import { CircleAlert, RotateCw } from "lucide-react";
import { type RefObject, use, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Icon } from "@applycalm/ui";
import { pageOnShow, type TabState } from "../../shared/browser.ts";
import type { Settings } from "../../shared/settings.ts";
import { CoveredContext } from "../frame/covered.ts";
import { FindHereButton, FindHereRow } from "../find/FindHere.tsx";
import { PaneDragContext } from "../frame/pane-drag.ts";
import type { Control } from "./browser-control.ts";
import { DrivingMark, NoPage, TOOLBAR } from "./BrowserPane.tsx";
import { EmptyPane, type EmptyPaneProps, HandBack, LINE } from "./EmptyPane.tsx";
import type { JobPages } from "./next-page.ts";
import { isFirst, refillsAt } from "./hand-back-place.ts";
import { HistoryButtons } from "./HistoryButtons.tsx";
import { useDragStill } from "./drag-still.ts";
import { AddressRefused, LiveAddress, useAddressField } from "./LiveAddress.tsx";
import { type More, MoreMenu, useMore } from "./LiveMore.tsx";
import { ClosingRow, LiveTabs } from "./LiveTabs.tsx";
import { usePageClosing } from "./page-closing.ts";
import { ProfileMark, ProfileRow, usePaneProfile, useProfileGroup } from "./PaneProfile.tsx";
import { PageFindBar, usePageFind } from "./PageFindBar.tsx";
import { PointButton, PointRow } from "./PointBar.tsx";
import { SaveJobButton } from "./SaveJobButton.tsx";
import { tabWithPage } from "./tab-with-page.ts";
import { useBrowserControl } from "./use-browser-control.ts";
import { usePointing } from "./use-pointing.ts";

/**
 * The tab's latest state, from the main process, or undefined before a page opens. The pane asks
 * for it on mount, because the tab keeps its page while the person visits another page of the app.
 */
export function useTabState(onTrouble: (error: unknown) => void): TabState | undefined {
  const [state, setState] = useState<TabState>();
  useEffect(() => {
    let heard = false;
    const stop = window.applycalm.onTabState((now) => {
      heard = true;
      setState(now);
    });
    // A change that arrives before the answer is newer than the answer.
    window.applycalm
      .getTabState()
      .then((now) => setState((seen) => (heard ? seen : now)), onTrouble);
    return stop;
  }, [onTrouble]);
  return state;
}

/**
 * Keeps the native view over `area`, and hides it when the area leaves the page, while the More
 * menu keeps it away, under the open menu and for the hold after a press closed it, and while a
 * pane's edge is dragged.
 */
function usePlacement(
  area: RefObject<HTMLDivElement | null>,
  stand: Pick<More, "away" | "onPlaced">,
  onTrouble: () => void,
): void {
  const { away, onPlaced } = stand;
  const covered = use(CoveredContext);
  useEffect(() => {
    if (away || covered) return undefined;
    const element = area.current;
    if (element === null) throw new Error("The page area is not on the page");
    const place = () => {
      const box = element.getBoundingClientRect();
      window.applycalm
        .placeBrowser({
          x: Math.round(box.x),
          y: Math.round(box.y),
          width: Math.round(box.width),
          height: Math.round(box.height),
        })
        .then(onPlaced, onTrouble);
    };
    const watch = new ResizeObserver(place);
    watch.observe(element);
    // A change of zoom can move the area in the window's pixels and keep its size in the page's.
    addEventListener("resize", place);
    return () => {
      watch.disconnect();
      removeEventListener("resize", place);
      window.applycalm.placeBrowser(null).catch(onTrouble);
    };
  }, [area, away, covered, onPlaced, onTrouble]);
}

/** Whether the native view has a place on the page: a page is open, and nothing is said instead. */
const hasPlace = (state: TabState | undefined, trouble: boolean): boolean =>
  !trouble && state !== undefined && state.failed === undefined && state.crashed !== true;

interface PageAreaProps extends PlacedProps, Pick<EmptyPaneProps, "application" | "opens"> {
  readonly state: TabState | undefined;
  /** Every tab, of which the agent works in the first alone. */
  readonly tabs: TabState | undefined;
  readonly trouble: boolean;
  /** The application whose form Hand back fills again, where the page area offers it. */
  readonly fills: string | undefined;
}

/** The page area: the native view's place once a page is open, or what the app says instead. */
function PageArea({ state, trouble, opens, ...rest }: PageAreaProps) {
  const { tabs, fills, application, ...placed } = rest;
  const first = isFirst(tabs);
  const { t } = useTranslation();
  if (trouble) return <NoPage text={t("browser.trouble")} />;
  if (state === undefined) {
    // What the pane said in one empty tab stays out of the next. The first can come meanwhile.
    const at = first ? "first" : tabs?.tabs[tabs.shown]?.id;
    const { onTrouble } = placed;
    return <EmptyPane key={at} {...{ application, opens, fills, first, onTrouble }} />;
  }
  if (state.failed !== undefined)
    return (
      <NoPage text={t("browser.notOpened")}>
        <div className="mt-2">
          <Reload {...placed} />
        </div>
      </NoPage>
    );
  if (state.crashed === true) return <Crashed fills={fills} {...placed} />;
  return <Placed {...placed} />;
}

/** Opens the page again that the pane says did not open or stopped. */
function Reload({ onTrouble }: Pick<PlacedProps, "onTrouble">) {
  const { t } = useTranslation();
  return (
    <Button icon={RotateCw} onClick={() => void window.applycalm.reload().catch(onTrouble)}>
      {t("browser.reload")}
    </Button>
  );
}

/** What the pane says of a page that crashed, and the Reload that opens it again. */
function Crashed({ fills, onTrouble }: Pick<PageAreaProps, "fills" | "onTrouble">) {
  const { t } = useTranslation();
  return (
    <NoPage text={t("browser.crashed")}>
      <p className={LINE}>{t("browser.crashedDetail")}</p>
      {fills === undefined ? null : <p className={LINE}>{t("browser.crashedRefill")}</p>}
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <Reload onTrouble={onTrouble} />
        {fills === undefined ? null : <HandBack application={fills} onTrouble={onTrouble} />}
      </div>
    </NoPage>
  );
}

interface PlacedProps {
  readonly more: More;
  /** The page the tab shows, so a picture of a page since left is dropped. */
  readonly tab: string;
  readonly onTrouble: () => void;
}

/**
 * The place the native view covers. The view hides when this leaves the page. Under the view lies
 * the still picture of the page, which shows from the More menu's opening until the view is back,
 * and while a pane's edge is dragged.
 */
function Placed({ more, tab, onTrouble }: PlacedProps) {
  const area = useRef<HTMLDivElement>(null);
  const dragStill = useDragStill(use(PaneDragContext)?.dragging === true, tab, onTrouble);
  const { onPlaced: menuPlaced } = more;
  const { onPlaced: dragPlaced } = dragStill;
  const onPlaced = useCallback(() => {
    menuPlaced();
    dragPlaced();
  }, [menuPlaced, dragPlaced]);
  usePlacement(area, { away: more.away || dragStill.away, onPlaced }, onTrouble);
  // Under a window the view hides, so the area is no longer the place a page shows.
  const covered = use(CoveredContext);
  return (
    <div
      ref={area}
      data-part={covered ? undefined : "page"}
      className="relative min-h-0 flex-1 overflow-hidden bg-paper"
    >
      {more.still === undefined ? null : (
        <img
          alt=""
          data-part="still"
          src={more.still}
          className="absolute inset-0 size-full object-cover object-top"
        />
      )}
      {/* Drawn at the size it was taken, so a drag uncovers or hides its edge and never squashes it. */}
      {dragStill.still === undefined ? null : (
        <img
          alt=""
          data-part="still"
          src={dragStill.still.src}
          className="absolute start-0 top-0 max-w-none"
          style={{ width: dragStill.still.width, height: dragStill.still.height }}
        />
      )}
    </div>
  );
}

/** The button that gives the tab to the person, or back to the agent. */
function ControlButton({ control }: { readonly control: Control | undefined }) {
  const { t } = useTranslation();
  if (control === undefined) return null;
  // A held Space must not activate a replacement button when the turn changes.
  if ("handBack" in control) {
    const { handBack } = control;
    return (
      <Button
        key={`back-${handBack}`}
        size="small"
        onClick={(event) => {
          // A double click on Take control can land here on its second press.
          if (event.detail < 2) void window.applycalm.handBack(handBack);
        }}
      >
        {t("browser.handBack")}
      </Button>
    );
  }
  const { application, turnId } = control;
  return (
    <Button
      key={`take-${application}-${turnId}`}
      size="small"
      onClick={() => void window.applycalm.takeControl(application, turnId)}
    >
      {t("browser.takeControl")}
    </Button>
  );
}

interface PaneProps {
  readonly settings: Settings;
  /** What the open application has to open in a tab with no page. */
  readonly opens?: JobPages | undefined;
  /** The open application, whose message can name fields of the page. */
  readonly application?: string;
  /** Only a fresh view of the open application can say its fill is due again. */
  readonly handBack?: boolean;
  /** Whether that Hand back fills the form again (live-fill.ts). */
  readonly refills?: boolean;
  /** The search whose list of jobs it stands beside, where no agent drives the page. */
  readonly list?: string;
  /**
   * The application whose address the person looks at beside Your turn's list. The page has its
   * profile and its form, and what the agent does there is not this pane's to say.
   */
  readonly beside?: string;
  /** Runs as the person closes the last page there. */
  readonly onLastClosed?: () => void;
}

function ActivityNotice() {
  const { t } = useTranslation();
  return (
    <p
      role="alert"
      className="flex shrink-0 items-center gap-1.5 px-1 text-small font-medium text-danger"
    >
      <Icon icon={CircleAlert} />
      <span className="text-balance @max-[34rem]/toolbar:max-w-20 @max-[34rem]/toolbar:text-meta @max-[34rem]/toolbar:leading-4!">
        {t("browser.activityUnavailable")}
      </span>
    </p>
  );
}

interface LiveMarkProps {
  /** The tabs, as the agent works in the first alone. */
  readonly tabs: TabState | undefined;
  readonly agent: boolean | null;
  readonly reads: boolean;
  readonly waits: boolean;
}

/** Who drives the tab, once that is known. */
function LiveMark({ agent, tabs, ...does }: LiveMarkProps) {
  if (agent === null) return null;
  // The strip leaves out a first tab whose page the person closed (LiveTabs.tsx).
  const away = tabs?.emptied === true ? "other" : "first";
  return <DrivingMark agent={agent} {...does} away={isFirst(tabs) ? undefined : away} />;
}

interface ActsProps {
  readonly application: string | undefined;
  readonly list: string | undefined;
  readonly state: TabState | undefined;
  readonly tabs: TabState | undefined;
  readonly fills: string | undefined;
  readonly drives: ReturnType<typeof useBrowserControl>;
  readonly pointing: ReturnType<typeof usePointing>;
  readonly placed: boolean;
  readonly onTrouble: () => void;
}

/** Who drives the page, and what the person can do with it for an application or a search. */
function Acts({ application, list, state, tabs, drives, ...rest }: ActsProps) {
  const { fills, pointing, placed, onTrouble } = rest;
  const { agent, reads, asks, busy, control, outage } = drives;
  return (
    <>
      {outage ? <ActivityNotice /> : null}
      <LiveMark {...{ tabs, reads }} agent={list === undefined ? agent : null} waits={asks} />
      <ControlButton control={fills === undefined ? control : undefined} />
      <FindHereButton state={state} list={list} crowded={application !== undefined} />
      <SaveJobButton state={state} busy={busy} onTrouble={onTrouble} />
      {application === undefined ? null : <PointButton pointing={pointing} placed={placed} />}
    </>
  );
}

/** Whether the bridge failed the pane, until it answers once more. */
function useTrouble() {
  const [trouble, setTrouble] = useState(false);
  const onTrouble = useCallback(() => setTrouble(true), []);
  const onAnswer = useCallback(() => setTrouble(false), []);
  return { trouble, onTrouble, onAnswer };
}

interface RowsProps extends Omit<Parameters<typeof ClosingRow>[0], "application"> {
  readonly address: Parameters<typeof AddressRefused>[0]["field"];
  readonly pointing: Parameters<typeof PointRow>[0]["pointing"];
  readonly profile: Parameters<typeof ProfileRow>[0];
  readonly application: string | undefined;
  readonly beside: string | undefined;
}

/** The rows under the toolbar, each there while it has something to say. */
function Rows({ address, pointing, profile, application, beside, ...closes }: RowsProps) {
  return (
    <>
      <AddressRefused field={address} />
      {beside === undefined ? <FindHereRow /> : null}
      <PointRow pointing={pointing} />
      <ProfileRow {...profile} />
      <ClosingRow {...closes} application={application ?? beside} />
    </>
  );
}

/** The real tab, through the main process, and who drives it: the agent while a run works. */
export function LiveBrowserPane(props: PaneProps) {
  const { settings, application, handBack = false, refills = false, list, beside } = props;
  const { t } = useTranslation();
  const { trouble, onTrouble, onAnswer } = useTrouble();
  const tabs = useTabState(onTrouble);
  const state = tabWithPage(tabs);
  const asked = handBack ? application : undefined;
  const drives = useBrowserControl(application, asked, state !== undefined);
  const { agent, control } = drives;
  const shown = state?.address ?? "";
  const address = useAddressField({ tabs, beside, shown, onTrouble, onAnswer });
  const tab = state === undefined ? "" : pageOnShow(state);
  const placed = hasPlace(state, trouble);
  const more = useMore(placed, tab, onTrouble);
  const find = usePageFind(placed);
  const pointing = usePointing({ application, tab: tabs?.tabs[tabs.shown]?.id, placed }, onTrouble);
  const profile = usePaneProfile(application ?? beside, settings);
  const closing = usePageClosing(tabs, { onLast: props.onLastClosed, onAnswer });
  const fills = refillsAt({ tabs, control, trouble, refills, application });
  const area = { more, tab, tabs, onTrouble, application, fills };
  return (
    <section
      data-part="browser"
      aria-label={t("browser.label")}
      className="flex min-w-0 flex-1 flex-col"
      onKeyDown={find.onKeyDown}
    >
      <LiveTabs state={tabs} {...{ onTrouble, onAnswer, closing, control }} />
      <div className={TOOLBAR}>
        <HistoryButtons {...{ state, onTrouble, onAnswer }} />
        <ProfileMark current={profile.current} crowded={beside === undefined && agent === true} />
        <LiveAddress field={address} />
        {beside === undefined ? (
          <Acts
            {...{ application, list, state, tabs, drives, fills, pointing, placed, onTrouble }}
          />
        ) : null}
        <MoreMenu
          look={state?.look}
          more={more}
          onFind={find.ask}
          reads={application === undefined ? undefined : state}
          profiles={useProfileGroup(profile)}
          onTrouble={onTrouble}
        />
      </div>
      {find.asked === 0 ? null : <PageFindBar find={find} onTrouble={onTrouble} />}
      <Rows {...{ address, pointing, profile, closing, control, application, beside }} />
      <CoveredContext value={use(CoveredContext) || profile.asked !== undefined || closing.asks}>
        <PageArea state={state} trouble={trouble} opens={props.opens} {...area} />
      </CoveredContext>
    </section>
  );
}
