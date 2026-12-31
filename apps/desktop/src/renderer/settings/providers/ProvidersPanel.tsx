import { CircleArrowUp, Clock, LoaderCircle, type LucideIcon, Plus, RefreshCw } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Button, Icon } from "@applycalm/ui";
import type { ToolKey } from "../../../shared/providers.ts";
import { ColourDot } from "../../account-colour.tsx";
import { useFrameData } from "../../frame/frame-data.ts";
import { placeOf, type ProviderRow, rowKey } from "./provider-rows.ts";
import { type ProviderStatus, providerName, STATUS_MARKS, statusWord } from "./provider-words.ts";
import { newsAfter, NO_NEWS } from "./row-news.ts";
import { newsKind, type ToolNews } from "./tool-updates.ts";

// The rows run to the card's edge, which clips a ring drawn outside them.
const RING = "outline-link focus-visible:outline-2 focus-visible:-outline-offset-2";

interface StatusProps {
  readonly status: ProviderStatus;
  /** The status is an old one, and its new check takes over a second. */
  readonly slow?: boolean | undefined;
}

export function StatusLine({ status, slow = false }: StatusProps) {
  const { t } = useTranslation();
  const shows = slow ? "checking" : status;
  const mark = STATUS_MARKS[shows];
  // The drawing turns in its icon, whose own box would grow and stand off the line.
  const turns =
    shows === "checking" ? "*:origin-center *:animate-spin motion-reduce:*:animate-none" : "";
  return (
    <span
      data-slow={slow ? "" : undefined}
      className="flex min-w-0 items-center gap-1.5 text-small text-ink-muted"
    >
      <Icon icon={mark.icon} className={`${mark.tone} ${turns}`} />
      <span className="truncate">{statusWord(t, status)}</span>
    </span>
  );
}

/** A provider's version, read left to right in Arabic too. */
export function Version({ version }: { readonly version: string }) {
  if (version === "") return null;
  return (
    <bdi dir="ltr" className="shrink-0 text-meta text-ink-muted tabular-nums">
      {version}
    </bdi>
  );
}

const nameOf = (t: TFunction, { id, account }: ProviderRow) =>
  account === undefined
    ? providerName(t, id)
    : t("settings.providers.accountTitle", { provider: providerName(t, id), name: account.name });

interface MarkProps {
  readonly icon: LucideIcon;
  readonly words: string;
  readonly spins?: boolean;
}

/** A newer version, or its update, beside a row's status. */
const Mark = ({ icon, words, spins = false }: MarkProps) => (
  <span data-part="behind" className="flex min-w-0 items-center gap-1.5 text-small text-ink-muted">
    <Icon
      icon={icon}
      className={`text-link ${spins ? "animate-spin motion-reduce:animate-none" : ""}`}
    />
    <span className="truncate">{words}</span>
  </span>
);

interface RowProps extends Pick<StatusProps, "slow"> {
  readonly row: ProviderRow;
  readonly selected: boolean;
  readonly news: ToolNews | undefined;
}

function Row({ row, selected, slow, news }: RowProps) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  const kind = newsKind(news);
  return (
    <a
      href={`${base}settings/${placeOf(row)}`}
      aria-current={selected ? "true" : undefined}
      className={`flex min-h-14 items-center gap-3 px-4 py-1 hover:bg-lit/60 aria-[current=true]:bg-lit ${RING}`}
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-baseline gap-3">
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <span className="truncate text-body font-medium text-ink">{nameOf(t, row)}</span>
            <ColourDot colour={row.colour} />
          </span>
          <Version version={row.version} />
        </span>
        <span className="flex flex-wrap items-center gap-x-3">
          <StatusLine status={row.status} slow={slow} />
          {kind === "out" ? (
            <Mark icon={CircleArrowUp} words={t("settings.providers.updateRow")} />
          ) : null}
          {kind === "updating" ? (
            <Mark icon={LoaderCircle} spins words={t("settings.providers.updating")} />
          ) : null}
          {kind === "waiting" ? (
            <Mark icon={Clock} words={t("settings.providers.updateWaits")} />
          ) : null}
        </span>
      </span>
    </a>
  );
}

/** Tells a screen reader of the rows whose status a check changed, and of no other. */
function News({ rows }: Pick<ProvidersPanelProps, "rows">) {
  const { t } = useTranslation();
  const [news, tell] = useState(NO_NEWS);
  const next = newsAfter(
    news,
    rows.map((row) => ({ key: rowKey(row), status: row.status, last: row.last })),
  );
  if (next !== news) tell(next);
  return (
    <div role="status" data-part="row-news" className="sr-only">
      {rows.map((row) => {
        const status = news.changed.get(rowKey(row));
        return status === undefined ? null : (
          <p key={rowKey(row)}>
            {t("settings.providers.changed", {
              name: nameOf(t, row),
              status: statusWord(t, status),
            })}
          </p>
        );
      })}
    </div>
  );
}

const NEWS = {
  out: (t: TFunction) => t("settings.providers.updateRow"),
  failed: (t: TFunction) => t("settings.providers.updateFailed"),
  updating: (t: TFunction) => t("settings.providers.updating"),
  waiting: (t: TFunction) => t("settings.providers.updateWaits"),
  updated: (t: TFunction) => t("settings.providers.updated"),
};

/** Tells a screen reader of each update, and of each check for one that failed, as it comes. */
function UpdateNews({ rows, news }: Pick<ProvidersPanelProps, "rows" | "news">) {
  const { t } = useTranslation();
  return (
    // Only the new line is read, not the others again.
    <div role="status" aria-atomic="false" data-part="update-news" className="sr-only">
      {rows.map((row) => {
        const kind = newsKind(news?.get(rowKey(row)));
        return kind === undefined || kind === "asking" ? null : (
          <p key={rowKey(row)}>
            {t("settings.providers.changed", { name: nameOf(t, row), status: NEWS[kind](t) })}
          </p>
        );
      })}
    </div>
  );
}

interface ProvidersPanelProps {
  readonly rows: readonly ProviderRow[];
  /** The keys of the rows that show an old answer and have waited over a second for a new one. */
  readonly slow: ReadonlySet<string>;
  /** What is new of each tool's version, by the row's key. */
  readonly news?: ReadonlyMap<ToolKey, ToolNews> | undefined;
  /** The key of the row whose settings show. */
  readonly selected: string;
  /** That a check runs, or how long ago the last one was, or undefined when none answered. */
  readonly checked: string | undefined;
  /** A check of every row runs, so another one waits. */
  readonly full: boolean;
  readonly onRefresh: () => void;
  readonly onAdd: () => void;
  /** The selected provider's settings. */
  readonly children: ReactNode;
}

/** How old the statuses are, with a new check and one more provider beside it. */
function Head(props: Pick<ProvidersPanelProps, "checked" | "full" | "onRefresh" | "onAdd">) {
  const { t } = useTranslation();
  const { checked, full } = props;
  // The button is off while its check runs, which takes the keyboard's place away. It comes back.
  const pressed = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (full || pressed.current === null) return;
    if (document.activeElement === document.body) pressed.current.focus({ preventScroll: true });
    pressed.current = null;
  }, [full]);
  return (
    <div className="flex flex-wrap items-center gap-2 text-small text-ink-muted">
      {checked === undefined ? null : <span role="status">{checked}</span>}
      <Button
        size="small"
        icon={RefreshCw}
        className="disabled:text-line-strong disabled:hover:bg-raised"
        disabled={full}
        onClick={(event) => {
          pressed.current = event.currentTarget;
          props.onRefresh();
        }}
      >
        {t("settings.providers.refresh")}
      </Button>
      <Button size="small" icon={Plus} onClick={props.onAdd}>
        {t("settings.providers.addProvider")}
      </Button>
    </div>
  );
}

/** Brings the settings of the provider the person chose into view where they stand under the list. */
function useInView(selected: string | undefined) {
  const list = useRef<HTMLUListElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  const shown = useRef(selected);
  useEffect(() => {
    if (shown.current === selected) return;
    shown.current = selected;
    const under = (detail.current?.offsetTop ?? 0) > (list.current?.offsetTop ?? 0);
    if (under) detail.current?.scrollIntoView({ block: "start" });
  }, [selected]);
  return { list, detail };
}

/**
 * Settings' Providers, as T3 Code lays them out: the list of providers at the start, and the
 * selected provider's settings beside it. Under 48 rem the settings drop under the list.
 */
export function ProvidersPanel(props: ProvidersPanelProps) {
  const { t } = useTranslation();
  const heading = useId();
  const { list, detail } = useInView(props.selected);
  return (
    <section
      aria-labelledby={heading}
      data-part="providers"
      className="@container/providers flex w-full max-w-4xl flex-col gap-3"
    >
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4">
        <h2 id={heading} className="text-heading font-medium text-ink">
          {t("settings.providers.title")}
        </h2>
        <Head {...props} />
      </div>
      <div className="flex flex-col overflow-hidden rounded-card border border-line bg-raised @min-[48rem]/providers:flex-row">
        <ul
          ref={list}
          aria-label={t("settings.providers.listLabel")}
          className="flex shrink-0 flex-col divide-y divide-line border-b border-line @min-[48rem]/providers:w-64 @min-[48rem]/providers:border-e @min-[48rem]/providers:border-b-0"
        >
          {props.rows.map((row) => (
            <li key={rowKey(row)}>
              <Row
                row={row}
                selected={rowKey(row) === props.selected}
                slow={props.slow.has(rowKey(row))}
                news={props.news?.get(rowKey(row))}
              />
            </li>
          ))}
        </ul>
        <News rows={props.rows} />
        <UpdateNews rows={props.rows} news={props.news} />
        <div ref={detail} data-part="provider-detail" className="flex min-w-0 flex-1 flex-col">
          {props.children}
        </div>
      </div>
    </section>
  );
}
