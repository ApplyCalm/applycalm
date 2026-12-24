import { BookmarkPlus, CircleAlert, RotateCw } from "lucide-react";
import { type RefObject, use, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, FOCUS, Icon, IconButton } from "@applycalm/ui";
import { Schema } from "effect";
import { AddressTextSchema, pageOnShow, type TabState } from "../../shared/browser.ts";
import { searchOfNew } from "../applications/search-route.ts";
import { useKnownSearch } from "../applications/use-known-search.ts";
import { CoveredContext } from "../frame/covered.ts";
import { useFrameData } from "../frame/frame-data.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import { PaneDragContext } from "../frame/pane-drag.ts";
import { NO_DRAFT, opened, tabMoved, typed } from "./address-draft.ts";
import type { Control } from "./browser-control.ts";
import { DrivingMark, NoPage, Tabs, TOOLBAR } from "./BrowserPane.tsx";
import { HistoryButtons } from "./HistoryButtons.tsx";
import { useDragStill } from "./drag-still.ts";
import { type More, MoreMenu, useMore } from "./LiveMore.tsx";
import { PageFindBar, usePageFind } from "./PageFindBar.tsx";
import { PointButton, PointRow } from "./PointBar.tsx";
import { canSavePage } from "./save-page.ts";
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

interface AddressProps {
  /** The tab's address, which the field shows until the person types. */
  readonly shown: string;
  readonly onTrouble: () => void;
  /** The bridge answered, so a trouble shown before is over. */
  readonly onAnswer: () => void;
}

/** The address the person types, kept as `address-draft.ts` says. */
function LiveAddress({ shown, onTrouble, onAnswer }: AddressProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(NO_DRAFT);
  const [refused, setRefused] = useState(false);
  const [lastShown, setLastShown] = useState(shown);
  if (shown !== lastShown) {
    setLastShown(shown);
    setDraft(tabMoved(draft));
  }
  const text = draft.typed ?? shown;
  // The address the tab shows now, which a send compares once it answers.
  const nowShown = useRef(shown);
  useEffect(() => {
    nowShown.current = shown;
  }, [shown]);
  const submit = async () => {
    const sending = text;
    const before = shown;
    // The bridge refuses an address it cannot take, which is the person's mistake, not a trouble.
    if (!Schema.is(AddressTextSchema)(sending)) {
      setRefused(true);
      return;
    }
    const done = await window.applycalm.openPage(sending);
    setRefused(!done);
    if (done) setDraft((now) => opened(now, sending, nowShown.current !== before));
    onAnswer();
  };
  return (
    <form
      className="mx-1 flex min-w-0 flex-1 @min-[44em]/toolbar:min-w-[12em]"
      onSubmit={(event) => {
        event.preventDefault();
        submit().catch(onTrouble);
      }}
    >
      <input
        type="text"
        dir={text === "" ? undefined : "ltr"}
        inputMode="url"
        spellCheck={false}
        autoComplete="off"
        aria-label={t("browser.address")}
        aria-invalid={refused}
        placeholder={t("browser.typeAddress")}
        value={text}
        onChange={(event) => {
          const edit = event.target.value;
          setDraft((now) => typed(now, edit));
          setRefused(false);
        }}
        className={`h-8 min-w-0 flex-1 rounded-control border border-line-strong bg-surface px-3 text-small text-ink placeholder:text-ink-muted aria-invalid:outline-2 aria-invalid:outline-danger ${FOCUS}`}
      />
    </form>
  );
}

/** Whether the native view has a place on the page: a page is open, and nothing is said instead. */
const hasPlace = (state: TabState | undefined, trouble: boolean): boolean =>
  !trouble && state !== undefined && state.failed === undefined && state.crashed !== true;

/** Whether the open application waits in the line, whose turn is what opens its page. */
function useWaits(application: string | undefined): boolean {
  const { line } = useFrameData();
  return line?.entries.some((one) => one.application === application) ?? false;
}

/** What the pane says while the open application has no page. */
function Empty({ waits }: { readonly waits: boolean }) {
  const { t } = useTranslation();
  if (!waits) return <NoPage />;
  return (
    <NoPage text={t("browser.noPage")}>
      <p className={LINE}>{t("browser.opensOnTurn")}</p>
    </NoPage>
  );
}

interface PageAreaProps extends PlacedProps {
  readonly state: TabState | undefined;
  readonly trouble: boolean;
  /** Whether the Hand back on show has the agent fill the page again. */
  readonly refills: boolean;
  /** Whether the application waits in the line. */
  readonly waits: boolean;
}

/** The page area: the native view's place once a page is open, or what the app says instead. */
function PageArea({ state, trouble, refills, waits, ...placed }: PageAreaProps) {
  const { t } = useTranslation();
  if (trouble) return <NoPage text={t("browser.trouble")} />;
  if (state === undefined) return <Empty waits={waits} />;
  if (state.failed !== undefined) return <NoPage text={t("browser.notOpened")} />;
  // The agent fills on the first tab alone.
  if (state.crashed === true)
    return <Crashed refills={refills && state.shown === 0} onTrouble={placed.onTrouble} />;
  return <Placed {...placed} />;
}

/** A line under what the pane says in the page's place. */
const LINE = "max-w-80 px-4 text-center text-small text-balance";

/** What the pane says of a page that crashed, and the Reload that opens it again. */
function Crashed({ refills, onTrouble }: Pick<PageAreaProps, "refills" | "onTrouble">) {
  const { t } = useTranslation();
  return (
    <NoPage text={t("browser.crashed")}>
      <p className={LINE}>{t("browser.crashedDetail")}</p>
      {refills ? <p className={LINE}>{t("browser.crashedRefill")}</p> : null}
      <Button
        icon={RotateCw}
        className="mt-2"
        onClick={() => {
          void window.applycalm.reload().catch(onTrouble);
        }}
      >
        {t("browser.reload")}
      </Button>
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

const offersBack = (control: Control | undefined): boolean =>
  control !== undefined && "handBack" in control;

/** The button that gives the tab to the person, or back to the agent. */
function ControlButton({ control }: { readonly control: Control }) {
  const { t } = useTranslation();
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

interface LiveTabsProps {
  readonly state: TabState | undefined;
  readonly onTrouble: () => void;
}

/** The tabs: the agent's first, then those its pages opened, which can close (ARCHITECTURE §4.5). */
function LiveTabs({ state, onTrouble }: LiveTabsProps) {
  const { t } = useTranslation();
  const tabs = (state?.tabs ?? [{ title: "", address: "" }]).map(({ title, address }) => ({
    name: title === "" ? t("browser.newTab") : title,
    host: address,
    path: "",
  }));
  return (
    <Tabs
      tabs={tabs}
      shown={state?.shown ?? 0}
      off
      canClose={(index) => index > 0}
      onShow={(index) => {
        void window.applycalm.showTab(index).catch(onTrouble);
      }}
      onClose={(index) => {
        // A tab that closes by itself meanwhile moves the ones after it, so its page names it.
        const id = state?.tabs[index]?.id;
        if (id !== undefined) void window.applycalm.closeTab(id).catch(onTrouble);
      }}
    />
  );
}

interface PaneProps {
  /** The open application, whose message can name fields of the page. */
  readonly application?: string;
  /** Only a fresh view of the open application can say its fill is due again. */
  readonly handBack?: boolean;
  /** Whether that Hand back fills the form again (live-fill.ts). */
  readonly refills?: boolean;
}

/** Saves the current tab as a job, at most one save in flight, without overriding navigation. */
function useSaveJob(onTrouble: () => void): {
  readonly saving: boolean;
  readonly save: () => void;
} {
  const [saving, setSaving] = useState(false);
  const address = use(PageAddressContext);
  const known = useKnownSearch();
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const save = useCallback(() => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    const from = address.current();
    void (async () => {
      try {
        const result = await window.applycalm.saveTabJob(known(searchOfNew(from)));
        if (!mounted.current || address.current() !== from) return;
        if (result.kind === "started") address.go(`#workspace/${result.application}`);
      } catch {
        onTrouble();
      } finally {
        inFlight.current = false;
        if (mounted.current) setSaving(false);
      }
    })();
  }, [address, known, onTrouble]);
  return { saving, save };
}

/** Toolbar button that saves the open job page without interrupting a working turn. */
function SaveJobButton({
  state,
  busy,
  onTrouble,
}: {
  readonly state: TabState | undefined;
  readonly busy: boolean;
  readonly onTrouble: () => void;
}) {
  const { t } = useTranslation();
  const { saving, save } = useSaveJob(onTrouble);
  return (
    <IconButton
      icon={BookmarkPlus}
      name={t("browser.saveJob")}
      disabled={!canSavePage(state, busy) || saving}
      onClick={save}
    />
  );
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

/** The real tab, through the main process, and who drives it: the agent while a run works. */
export function LiveBrowserPane({ application, handBack = false, refills = false }: PaneProps) {
  const { t } = useTranslation();
  const [trouble, setTrouble] = useState(false);
  const onTrouble = useCallback(() => setTrouble(true), []);
  const onAnswer = useCallback(() => setTrouble(false), []);
  const tabs = useTabState(onTrouble);
  const state = tabWithPage(tabs);
  const { agent, reads, asks, busy, control, outage } = useBrowserControl(
    application,
    handBack ? application : undefined,
    state !== undefined,
  );
  const tab = state === undefined ? "" : pageOnShow(state);
  const placed = hasPlace(state, trouble);
  const more = useMore(placed, tab, onTrouble);
  const find = usePageFind(placed);
  const pointing = usePointing(application, placed, onTrouble);
  const waits = useWaits(application);
  const area = { more, tab, onTrouble, waits, refills: refills && offersBack(control) };
  return (
    <section
      data-part="browser"
      aria-label={t("browser.label")}
      className="flex min-w-0 flex-1 flex-col"
      onKeyDown={find.onKeyDown}
    >
      <LiveTabs state={tabs} onTrouble={onTrouble} />
      <div className={TOOLBAR}>
        <HistoryButtons state={state} onTrouble={onTrouble} />
        <LiveAddress shown={state?.address ?? ""} onTrouble={onTrouble} onAnswer={onAnswer} />
        {outage ? <ActivityNotice /> : null}
        {agent === null ? null : <DrivingMark agent={agent} reads={reads} waits={asks} />}
        {control === undefined ? null : <ControlButton control={control} />}
        <SaveJobButton state={state} busy={busy} onTrouble={onTrouble} />
        {application === undefined ? null : <PointButton pointing={pointing} placed={placed} />}
        <MoreMenu look={state?.look} more={more} onFind={find.ask} onTrouble={onTrouble} />
      </div>
      {find.asked === 0 ? null : <PageFindBar find={find} onTrouble={onTrouble} />}
      <PointRow pointing={pointing} />
      <PageArea state={state} trouble={trouble} {...area} />
    </section>
  );
}
