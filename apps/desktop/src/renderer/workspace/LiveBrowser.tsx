import { ArrowLeft, ArrowRight, BookmarkPlus, RotateCw } from "lucide-react";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, FOCUS, IconButton } from "@applycalm/ui";
import { Schema } from "effect";
import { AddressTextSchema, type TabState } from "../../shared/browser.ts";
import { NO_DRAFT, opened, tabMoved, typed } from "./address-draft.ts";
import { DrivingMark, NoPage, Tabs } from "./BrowserPane.tsx";
import { canSavePage } from "./save-page.ts";

/**
 * The tab's latest state, from the main process, or undefined before a page opens. The pane asks
 * for it on mount, because the tab keeps its page while the person visits another page of the app.
 */
function useTabState(onTrouble: () => void): TabState | undefined {
  const [state, setState] = useState<TabState>();
  useEffect(() => {
    const stop = window.applycalm.onTabState(setState);
    // A change that arrives before the answer is newer than the answer.
    window.applycalm.getTabState().then((now) => setState((seen) => seen ?? now), onTrouble);
    return stop;
  }, [onTrouble]);
  return state;
}

/** Keeps the native view over `area`, and hides it when the area leaves the page. */
function usePlacement(area: RefObject<HTMLDivElement | null>, onTrouble: () => void): void {
  useEffect(() => {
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
        .catch(onTrouble);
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
  }, [area, onTrouble]);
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
      className="mx-1 flex min-w-0 flex-1"
      onSubmit={(event) => {
        event.preventDefault();
        submit().catch(onTrouble);
      }}
    >
      <input
        type="text"
        dir="ltr"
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

interface PageAreaProps {
  readonly state: TabState | undefined;
  readonly trouble: boolean;
  readonly onTrouble: () => void;
}

/** The page area: the native view's place once a page is open, or what the app says instead. */
function PageArea({ state, trouble, onTrouble }: PageAreaProps) {
  const { t } = useTranslation();
  if (trouble) return <NoPage text={t("browser.trouble")} />;
  if (state === undefined) return <NoPage />;
  if (state.failed !== undefined) return <NoPage text={t("browser.notOpened")} />;
  return <Placed onTrouble={onTrouble} />;
}

/** The place the native view covers. The view hides when this leaves the page. */
function Placed({ onTrouble }: { readonly onTrouble: () => void }) {
  const area = useRef<HTMLDivElement>(null);
  usePlacement(area, onTrouble);
  return <div ref={area} data-part="page" className="min-h-0 flex-1 bg-paper" />;
}

/** Take control while the agent fills, or Hand back once the person drives (ARCHITECTURE §4.3). */
export type Control = { readonly take: () => void } | { readonly handBack: () => void };

/** The button that gives the tab to the person, or back to the agent. */
function ControlButton({ control }: { readonly control: Control }) {
  const { t } = useTranslation();
  const take = "take" in control;
  return (
    <Button className="h-8" onClick={take ? control.take : control.handBack}>
      {take ? t("browser.takeControl") : t("browser.handBack")}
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
        void window.applycalm.closeTab(index).catch(onTrouble);
      }}
    />
  );
}

interface PaneProps {
  /** The agent drives the tab. */
  readonly agent?: boolean;
  /** It drives only to read, as before the person confirms a site. */
  readonly reads?: boolean;
  /** A turn of the open application is working, even if it does not drive the tab. */
  readonly busy?: boolean;
  readonly control?: Control | undefined;
}

/** Saves the current tab as a job, at most one save in flight, without overriding navigation. */
function useSaveJob(onTrouble: () => void): {
  readonly saving: boolean;
  readonly save: () => void;
} {
  const [saving, setSaving] = useState(false);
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
    const from = location.hash;
    void (async () => {
      try {
        const result = await window.applycalm.saveTabJob();
        if (!mounted.current || location.hash !== from) return;
        if (result.kind === "started") location.hash = `workspace/${result.application}`;
        if (result.kind === "saved") location.hash = `applications/${result.application}`;
      } catch {
        onTrouble();
      } finally {
        inFlight.current = false;
        if (mounted.current) setSaving(false);
      }
    })();
  }, [onTrouble]);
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

/** The real tab, through the main process, and who drives it: the agent while a run works. */
export function LiveBrowserPane({
  agent = false,
  reads = false,
  busy = false,
  control,
}: PaneProps) {
  const { t } = useTranslation();
  const [trouble, setTrouble] = useState(false);
  const onTrouble = useCallback(() => setTrouble(true), []);
  const onAnswer = useCallback(() => setTrouble(false), []);
  const state = useTabState(onTrouble);
  const open = state !== undefined;
  return (
    <section
      data-part="browser"
      aria-label={t("browser.label")}
      className="flex min-w-0 flex-1 flex-col"
    >
      <LiveTabs state={state} onTrouble={onTrouble} />
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-line px-2">
        <IconButton
          icon={ArrowLeft}
          pointing
          name={t("browser.back")}
          disabled={state?.canGoBack !== true}
          onClick={() => {
            void window.applycalm.goBack().catch(onTrouble);
          }}
        />
        <IconButton
          icon={ArrowRight}
          pointing
          name={t("browser.forward")}
          disabled={state?.canGoForward !== true}
          onClick={() => {
            void window.applycalm.goForward().catch(onTrouble);
          }}
        />
        <IconButton
          icon={RotateCw}
          name={t("browser.reload")}
          disabled={!open}
          onClick={() => {
            void window.applycalm.reload().catch(onTrouble);
          }}
        />
        <LiveAddress shown={state?.address ?? ""} onTrouble={onTrouble} onAnswer={onAnswer} />
        <DrivingMark agent={agent} reads={reads} />
        {control === undefined ? null : <ControlButton control={control} />}
        <SaveJobButton state={state} busy={agent || reads || busy} onTrouble={onTrouble} />
      </div>
      <PageArea state={state} trouble={trouble} onTrouble={onTrouble} />
    </section>
  );
}
