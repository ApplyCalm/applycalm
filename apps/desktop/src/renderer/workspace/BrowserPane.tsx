import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  BookOpen,
  CirclePause,
  EllipsisVertical,
  Globe,
  Hand,
  PenLine,
  Plus,
  RotateCw,
  X,
} from "lucide-react";
import type { TFunction } from "i18next";
import { type ReactNode, use, useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Application, Tab } from "../preview/model.ts";
import { Button, FOCUS, Icon, IconButton, PAGE_ICON } from "@applycalm/ui";
import { CoveredContext } from "../frame/covered.ts";
import { NEW_TAB, withShortcut } from "../shortcuts.ts";
import { OFF } from "./use-action.ts";
import { WebPage } from "./WebPage.tsx";

interface TabsProps {
  readonly tabs: readonly Tab[];
  /** The tab on show, by its place in `tabs`. */
  readonly shown?: number;
  /** Whether the tab at `index` has something to close. It has no X without. */
  readonly canClose?: (index: number) => boolean;
  /** Why the tab at `index` can't close now, which a pointer on its X and a screen reader get. */
  readonly whyOpen?: (index: number) => string | undefined;
  readonly onShow?: (index: number) => void;
  readonly onClose?: (index: number) => void;
  /** Why no tab can open now, which a pointer on the plus and a screen reader get. */
  readonly whyNoNew?: string | undefined;
  readonly onNew?: () => void;
  /** No tab can be opened from here at all, so there is no plus. */
  readonly fixed?: boolean;
}

// Watch the strip. A new address replaces the tab element and must not move Close under the pointer.
function revealTab(strip: HTMLUListElement | null, shown: number) {
  if (!strip) return undefined;
  const reveal = () => {
    if (strip.scrollWidth <= strip.clientWidth) return;
    // Resizing must not scroll a keyboard user's next action out of sight.
    const target = strip.querySelector("li:focus-within") ?? strip.children.item(shown);
    target?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  const sizes = new ResizeObserver(reveal);
  sizes.observe(strip);
  return () => sizes.disconnect();
}

const DIMMED = `${OFF} aria-disabled:hover:text-line-strong`;

interface CloseTabProps {
  /** What the tab shows, which a screen reader gets with the button. */
  readonly tab: string;
  readonly why: string | undefined;
  readonly onClose: () => void;
}

/** The X of a tab. One whose page can't close now is dimmed, and a press on it says why. */
function CloseTab({ tab, why, onClose }: CloseTabProps) {
  const { t } = useTranslation();
  const name = t("browser.closeTab");
  return (
    <IconButton
      icon={X}
      name={name}
      title={why ?? name}
      aria-description={why ?? tab}
      className={`size-6 ${DIMMED}`}
      aria-disabled={why === undefined ? undefined : true}
      onClick={onClose}
    />
  );
}

export function Tabs(props: TabsProps) {
  const { tabs, shown = 0, canClose, whyOpen, onShow, onClose, whyNoNew, onNew, fixed } = props;
  const { t } = useTranslation();
  // Three tabs fit at the minimum pane width. Keep their outlines outside the buttons.
  const scroll = tabs.length > 3;
  const reveal = useCallback((strip: HTMLUListElement | null) => revealTab(strip, shown), [shown]);
  return (
    <div className="flex h-10 shrink-0 items-end gap-1 border-b border-line bg-sunken px-2">
      <ul
        ref={scroll ? reveal : undefined}
        aria-label={t("browser.tabs")}
        className={`flex min-w-0 gap-1 ${scroll ? "overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&_button]:focus-visible:-outline-offset-2" : ""}`}
      >
        {tabs.map((tab, index) => (
          <li
            // Two tabs can show one address, so a tab is known by its place too.
            key={`${String(index)} ${tab.host}${tab.path}`}
            className={`flex h-8 max-w-56 items-center gap-1 rounded-t-control ps-3 ${(canClose?.(index) ?? true) ? "pe-1" : "pe-3"} ${scroll ? "min-w-28" : "min-w-0"} ${
              index === shown ? "border border-b-0 border-line bg-surface" : "hover:bg-lit"
            }`}
            // The middle button closes a tab as its X does, as in T3 Code and a browser.
            onAuxClick={(event) => {
              if (event.button === 1 && (canClose?.(index) ?? true)) onClose?.(index);
            }}
          >
            {/* A title that does not fit is cut at its own end, whatever the app's language. */}
            <button
              type="button"
              dir="auto"
              aria-current={index === shown ? "true" : undefined}
              className={`min-w-0 flex-1 self-stretch truncate text-start text-small ${scroll ? "-mx-1 px-1" : ""} ${FOCUS}`}
              onClick={() => onShow?.(index)}
            >
              {tab.name}
            </button>
            {(canClose?.(index) ?? true) ? (
              <CloseTab tab={tab.name} why={whyOpen?.(index)} onClose={() => onClose?.(index)} />
            ) : null}
          </li>
        ))}
      </ul>
      {fixed === true ? null : (
        <IconButton
          icon={Plus}
          name={t("browser.newTab")}
          title={whyNoNew ?? withShortcut(t, t("browser.newTab"), NEW_TAB)}
          aria-description={whyNoNew}
          data-part="new-tab"
          className={DIMMED}
          aria-disabled={whyNoNew === undefined ? undefined : true}
          onClick={onNew}
        />
      )}
    </div>
  );
}

interface DrivingProps {
  readonly agent: boolean;
  /** The agent drives only to read, before it fills any form. */
  readonly reads?: boolean;
  /** The agent does nothing until the person answers its card. */
  readonly waits?: boolean;
  /** Which tab it is in, where another one is on show. */
  readonly away?: "first" | "other" | undefined;
}

const DRIVING = {
  fills: { icon: PenLine, look: "text-link" },
  reads: { icon: BookOpen, look: "text-link" },
  waits: { icon: CirclePause, look: "text-attention" },
  person: { icon: Hand, look: "" },
} as const;

/**
 * The browser's bar. It counts its width in its own text, so a bar too narrow for its words at the
 * person's text size shows the driving mark as its icon, and the address keeps the site whole.
 * Between the two, the mark's words are cut before the site is.
 */
export const TOOLBAR =
  "@container/toolbar flex h-10 shrink-0 items-center gap-1 border-b border-line px-2 text-small";

/** What the mark says of the agent, with its tab where that is not the one on show. */
function agentWords(t: TFunction, does: "fills" | "reads" | "waits", away: DrivingProps["away"]) {
  const here = {
    fills: t("browser.agentDriving"),
    reads: t("browser.agentReading"),
    waits: t("browser.agentWaiting"),
  };
  const first = {
    fills: t("browser.agentDrivingFirst"),
    reads: t("browser.agentReadingFirst"),
    waits: t("browser.agentWaitingFirst"),
  };
  const other = {
    fills: t("browser.agentDrivingOther"),
    reads: t("browser.agentReadingOther"),
    waits: t("browser.agentWaitingOther"),
  };
  return (away === undefined ? here : { first, other }[away])[does];
}

/** The signature: who drives the browser, the agent or the person (DESIGN.md). */
export function DrivingMark({ agent, reads = false, waits = false, away }: DrivingProps) {
  const { t } = useTranslation();
  const agentDoes = waits ? "waits" : reads ? "reads" : "fills";
  const does = agent ? agentDoes : "person";
  const words = agent ? agentWords(t, agentDoes, away) : t("browser.personDriving");
  const { icon, look } = DRIVING[does];
  return (
    <span
      role="status"
      title={words}
      className={`inline-flex h-7 items-center gap-1.5 rounded-full border border-line bg-lit px-2.5 text-small font-medium @min-[44em]/toolbar:min-w-[5em] @max-[44em]/toolbar:shrink-0 @max-[44em]/toolbar:px-1.5`}
    >
      <Icon icon={icon} className={look} />
      <span className="@min-[44em]/toolbar:truncate @max-[44em]/toolbar:sr-only">{words}</span>
    </span>
  );
}

/** Where a tab is, for a person who can't type another address there. */
export function Address({ tab }: { readonly tab: Pick<Tab, "host" | "path"> }) {
  const { t } = useTranslation();
  return (
    <p
      dir="ltr"
      className="mx-1 flex h-8 min-w-min flex-1 items-center rounded-control border border-line-strong bg-surface px-3 text-small"
    >
      <span className="sr-only">{t("browser.address")}</span>
      {/* The site always shows whole. Only the path is cut. */}
      <span data-host="" className="shrink-0 text-ink">
        {tab.host}
      </span>
      <span className="w-6 shrink-0 grow truncate text-ink-muted">{tab.path}</span>
    </p>
  );
}

/** The address of a tab the person drives, where they type the page to open. */
function AddressField() {
  const { t } = useTranslation();
  const [empty, setEmpty] = useState(true);
  return (
    <input
      type="text"
      dir={empty ? undefined : "ltr"}
      onChange={(event) => setEmpty(event.target.value === "")}
      inputMode="url"
      spellCheck={false}
      autoComplete="off"
      aria-label={t("browser.address")}
      placeholder={t("browser.typeAddress")}
      className={`mx-1 h-8 min-w-0 flex-1 rounded-control border border-line-strong bg-surface px-3 text-small text-ink placeholder:text-ink-muted ${FOCUS}`}
    />
  );
}

interface NoPageProps {
  readonly text?: string;
  /** What follows the text, which is then its heading: more words, or what the person can do. */
  readonly children?: ReactNode;
}

/** A tab with no page on show. The app draws it, since the native view opens only with a page. */
export function NoPage({ text, children }: NoPageProps) {
  const { t } = useTranslation();
  const covered = use(CoveredContext);
  return (
    <div
      data-part={covered ? undefined : "page"}
      className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 bg-paper text-ink-muted"
    >
      <Icon icon={Globe} className={PAGE_ICON.sky} />
      <p className={children ? "text-heading font-medium text-ink" : "text-small"}>
        {text ?? t("browser.noPage")}
      </p>
      {children}
    </div>
  );
}

/** The browser of a new application: one new tab, driven by the person, with no page yet. */
export function NewBrowserPane() {
  const { t } = useTranslation();
  return (
    <section
      data-part="browser"
      aria-label={t("browser.label")}
      className="flex min-w-0 flex-1 flex-col"
    >
      <Tabs tabs={[{ name: t("browser.newTab"), host: "", path: "" }]} />
      <div className={TOOLBAR}>
        <IconButton icon={ArrowLeft} pointing name={t("browser.back")} disabled />
        <IconButton icon={ArrowRight} pointing name={t("browser.forward")} disabled />
        <IconButton icon={RotateCw} name={t("browser.reload")} disabled />
        <AddressField />
        <DrivingMark agent={false} />
        <IconButton icon={BookmarkPlus} name={t("browser.saveJob")} disabled />
        <IconButton icon={EllipsisVertical} name={t("browser.more")} disabled />
      </div>
      <NoPage />
    </section>
  );
}

/** The browser: this application's tabs, the toolbar with the driving mark, and the page. */
export function BrowserPane({ application }: { readonly application: Application }) {
  const { t } = useTranslation();
  const [agent, setAgent] = useState(application.agentDriving);
  // "Hand back" shows only after the person took control from an agent that was filling.
  const [took, setTook] = useState(application.handBack === true);
  const shown = application.shownTab ?? 0;
  const current = application.tabs[shown];
  return (
    <section
      data-part="browser"
      aria-label={t("browser.label")}
      className="flex min-w-0 flex-1 flex-col"
    >
      <Tabs
        tabs={
          application.tabs.length === 0
            ? [{ name: t("browser.newTab"), host: "", path: "" }]
            : application.tabs
        }
        shown={shown}
      />
      <div className={TOOLBAR}>
        <IconButton icon={ArrowLeft} pointing name={t("browser.back")} />
        <IconButton icon={ArrowRight} pointing name={t("browser.forward")} />
        <IconButton icon={RotateCw} name={t("browser.reload")} />
        {current === undefined ? <span className="flex-1" /> : <Address tab={current} />}
        <DrivingMark agent={agent} reads={application.agentReads === true} />
        {agent || took ? (
          <Button
            size="small"
            onClick={() => {
              setAgent(!agent);
              setTook(agent);
            }}
          >
            {agent ? t("browser.takeControl") : t("browser.handBack")}
          </Button>
        ) : null}
        <IconButton icon={BookmarkPlus} name={t("browser.saveJob")} />
        <IconButton icon={EllipsisVertical} name={t("browser.more")} />
      </div>
      {application.page === undefined ? <NoPage /> : <WebPage page={application.page} />}
    </section>
  );
}
