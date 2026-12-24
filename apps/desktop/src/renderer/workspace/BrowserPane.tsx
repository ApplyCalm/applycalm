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
import { type ReactNode, use, useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Application, Tab } from "../preview/model.ts";
import { Button, FOCUS, Icon, IconButton } from "@applycalm/ui";
import { CoveredContext } from "../frame/covered.ts";
import { WebPage } from "./WebPage.tsx";

interface TabsProps {
  readonly tabs: readonly Tab[];
  /** The tab on show, by its place in `tabs`. */
  readonly shown?: number;
  /** Adding a tab is off, and closing one, until something answers them. */
  readonly off?: boolean;
  /** Whether the tab at `index` can close, as a tab a page opened can while adding stays off. */
  readonly canClose?: (index: number) => boolean;
  readonly onShow?: (index: number) => void;
  readonly onClose?: (index: number) => void;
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

export function Tabs({ tabs, shown = 0, off = false, canClose, onShow, onClose }: TabsProps) {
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
            className={`flex h-8 max-w-56 items-center gap-1 rounded-t-control ps-3 pe-1 ${scroll ? "min-w-28" : "min-w-0"} ${
              index === shown ? "border border-b-0 border-line bg-surface" : "hover:bg-lit"
            }`}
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
            <IconButton
              icon={X}
              name={t("browser.closeTab")}
              className="size-6"
              disabled={!(canClose?.(index) ?? !off)}
              onClick={() => onClose?.(index)}
            />
          </li>
        ))}
      </ul>
      <IconButton icon={Plus} name={t("browser.newTab")} className="mb-1" disabled={off} />
    </div>
  );
}

interface DrivingProps {
  readonly agent: boolean;
  /** The agent drives only to read, before it fills any form. */
  readonly reads?: boolean;
  /** The agent does nothing until the person answers its card. */
  readonly waits?: boolean;
}

const DRIVING = {
  fills: { icon: PenLine, look: "border-accent bg-accent-soft text-accent-ink" },
  reads: { icon: BookOpen, look: "border-accent bg-accent-soft text-accent-ink" },
  waits: { icon: CirclePause, look: "border-attention bg-raised text-ink" },
  person: { icon: Hand, look: "border-line-strong bg-raised text-ink" },
} as const;

/**
 * The browser's bar. It counts its width in its own text, so a bar too narrow for its words at the
 * person's text size shows the driving mark as its icon, and the address keeps the site whole.
 * Between the two, the mark's words are cut before the site is.
 */
export const TOOLBAR =
  "@container/toolbar flex h-10 shrink-0 items-center gap-1 border-b border-line px-2 text-small";

/** The signature: who drives the browser, the agent or the person (DESIGN.md). */
export function DrivingMark({ agent, reads = false, waits = false }: DrivingProps) {
  const { t } = useTranslation();
  const agentDoes = waits ? "waits" : reads ? "reads" : "fills";
  const does = agent ? agentDoes : "person";
  const words = {
    fills: t("browser.agentDriving"),
    reads: t("browser.agentReading"),
    waits: t("browser.agentWaiting"),
    person: t("browser.personDriving"),
  }[does];
  const { icon, look } = DRIVING[does];
  return (
    <span
      role="status"
      title={words}
      className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-small font-medium @min-[44em]/toolbar:min-w-[5em] @max-[44em]/toolbar:shrink-0 @max-[44em]/toolbar:px-1.5 ${look}`}
    >
      <Icon icon={icon} className={waits ? "text-attention" : ""} />
      <span className="@min-[44em]/toolbar:truncate @max-[44em]/toolbar:sr-only">{words}</span>
    </span>
  );
}

function Address({ tab }: { readonly tab: Tab }) {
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
      <Icon icon={Globe} />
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
