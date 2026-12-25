import { RefreshCw } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button, Icon } from "@applycalm/ui";
import type { ProviderId } from "../../../shared/providers.ts";
import type { AccountColour } from "../../../shared/settings.ts";
import { ColourDot } from "../../account-colour.tsx";
import { useFrameData } from "../../frame/frame-data.ts";
import { placeOf } from "./other-agent.ts";
import { type ProviderStatus, providerName, STATUS_MARKS, statusWord } from "./provider-words.ts";

/** What the list says about one provider, or about one of the Codex accounts the person added. */
export interface ProviderRow {
  readonly id: ProviderId;
  readonly account?: { readonly id: string; readonly name: string } | undefined;
  /** The colour the person gave this Codex, to tell it from the others. */
  readonly colour?: AccountColour | undefined;
  readonly version: string;
  readonly status: ProviderStatus;
}

/** The row's own key: the account's id, or the provider's. */
export const rowKey = (row: ProviderRow) => row.account?.id ?? row.id;

// The rows run to the card's edge, which clips a ring drawn outside them.
const RING = "outline-accent focus-visible:outline-2 focus-visible:-outline-offset-2";

export function StatusLine({ status }: { readonly status: ProviderStatus }) {
  const { t } = useTranslation();
  const mark = STATUS_MARKS[status];
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-small text-ink-muted">
      <Icon icon={mark.icon} className={mark.tone} />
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

function Row({ row, selected }: { readonly row: ProviderRow; readonly selected: boolean }) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  const name =
    row.account === undefined
      ? providerName(t, row.id)
      : t("settings.providers.accountTitle", {
          provider: providerName(t, row.id),
          name: row.account.name,
        });
  return (
    <a
      href={`${base}settings/${placeOf(row)}`}
      aria-current={selected ? "true" : undefined}
      className={`flex h-14 items-center gap-3 px-4 hover:bg-lit/60 aria-[current=true]:bg-lit ${RING}`}
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-baseline gap-3">
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <span className="truncate text-body font-medium text-ink">{name}</span>
            <ColourDot colour={row.colour} />
          </span>
          <Version version={row.version} />
        </span>
        <StatusLine status={row.status} />
      </span>
    </a>
  );
}

interface ProvidersPanelProps {
  readonly rows: readonly ProviderRow[];
  /** The key of the row whose settings show, if one is open. */
  readonly selected: string | undefined;
  /** How long ago the providers were checked, in words, or undefined when no check answered. */
  readonly checked: string | undefined;
  readonly checking: boolean;
  readonly onRefresh: () => void;
  /** The selected provider's settings. */
  readonly children: ReactNode;
}

/**
 * Settings' Providers, as T3 Code lays them out: the list of providers at the start, and the
 * selected provider's settings beside it. Under 48 rem the settings drop under the list.
 */
export function ProvidersPanel(props: ProvidersPanelProps) {
  const { t } = useTranslation();
  const heading = useId();
  // The button is off while its check runs, which takes the keyboard's place away. It comes back.
  const pressed = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (props.checking || pressed.current === null) return;
    if (document.activeElement === document.body) pressed.current.focus({ preventScroll: true });
    pressed.current = null;
  }, [props.checking]);
  const checked = props.checking ? t("settings.providers.checking") : props.checked;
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
        <div className="flex items-center gap-2 text-small text-ink-muted">
          {checked === undefined ? null : <span role="status">{checked}</span>}
          <Button
            size="small"
            icon={RefreshCw}
            className="disabled:text-line-strong disabled:hover:bg-raised"
            disabled={props.checking}
            onClick={(event) => {
              pressed.current = event.currentTarget;
              props.onRefresh();
            }}
          >
            {t("settings.providers.refresh")}
          </Button>
        </div>
      </div>
      <div className="flex flex-col overflow-hidden rounded-card border border-line bg-raised @min-[48rem]/providers:flex-row">
        <ul
          aria-label={t("settings.providers.listLabel")}
          className="flex shrink-0 flex-col divide-y divide-line border-b border-line @min-[48rem]/providers:w-64 @min-[48rem]/providers:border-e @min-[48rem]/providers:border-b-0"
        >
          {props.rows.map((row) => (
            <li key={rowKey(row)}>
              <Row row={row} selected={rowKey(row) === props.selected} />
            </li>
          ))}
        </ul>
        <div data-part="provider-detail" className="flex min-w-0 flex-1 flex-col">
          {props.children}
        </div>
      </div>
    </section>
  );
}
