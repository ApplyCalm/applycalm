// The Usage page's rows by model, application, account or day.
import { FOCUS } from "@applycalm/ui";
import type { ReactNode } from "react";
import type { CodexAccount } from "../../../shared/settings.ts";
import type { Priced, WorkedOn } from "../../../shared/usage.ts";
import { atWork } from "../../applications/live-record.ts";
import { count, dollars, duration } from "../../format.ts";
import type { Column } from "./columns.ts";
import type { Figures, Group, Measure, Period } from "./figures.ts";
import { ProviderMark } from "./UsageProviders.tsx";
import {
  accountWords,
  amountWords,
  bucketWords,
  modelWords,
  paidWords,
  type Speak,
  workWords,
} from "./usage-words.ts";

interface Line {
  readonly key: string;
  readonly name: ReactNode;
  readonly figures: Figures;
  /** How long the agent worked, for a row of an application. */
  readonly worked?: string | undefined;
}

const LINK = `cursor-pointer rounded-chip text-start text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink ${FOCUS}`;

/** The models, each a button that opens what is known of it. */
export const modelLines = (
  { t }: Speak,
  groups: readonly Group[],
  onModel: (of: Priced) => void,
): readonly Line[] =>
  groups.map(({ key, of: { provider, model }, figures }) => ({
    key,
    figures,
    name: (
      <span className="flex items-center gap-2">
        <ProviderMark provider={provider} />
        <button type="button" className={LINK} onClick={() => onModel({ provider, model })}>
          <bdi className="wrap-anywhere">{modelWords(t, model)}</bdi>
        </button>
      </span>
    ),
  }));

export const accountLines = (
  { t }: Speak,
  groups: readonly Group[],
  accounts: readonly CodexAccount[],
): readonly Line[] =>
  groups.map(({ key, of, figures }) => ({
    key,
    figures,
    name: (
      <span className="flex items-center gap-2">
        <ProviderMark provider={of.provider} />
        <span className="wrap-anywhere">{accountWords(t, of, accounts)}</span>
      </span>
    ),
  }));

/** The applications, each a link to its page, with how long the agent worked on it. */
export const workLines = (
  { t, locale }: Speak,
  groups: readonly Group[],
  applications: readonly WorkedOn[],
): readonly Line[] =>
  groups.map(({ key, of, figures }) => {
    const words = workWords(t, of, applications);
    const known = applications.find(({ id }) => id === of.application);
    if (known === undefined) return { key, figures, name: words };
    const seconds = Math.round(known.agentMs / 1000);
    return {
      key,
      figures,
      worked: seconds === 0 ? undefined : duration(seconds, locale),
      name: (
        <a
          href={`#${atWork(known.status) ? "workspace" : "applications"}/${known.id}`}
          className={`${LINK} wrap-anywhere`}
        >
          {words}
        </a>
      ),
    };
  });

/** The hours or days something was used in, the latest first. */
export const dayLines = (
  { locale }: Speak,
  columns: readonly Column[],
  days: Period,
): readonly Line[] =>
  columns
    .filter(({ figures }) => figures.turns > 0)
    .map(({ bucket, figures }) => ({
      key: String(bucket.from),
      figures,
      name: bucketWords(bucket, days, locale),
    }))
    .toReversed();

/** A count at the row's end, with its last digit under the others' in Arabic too. */
function Digits({ words, room }: { readonly words: string; readonly room: number }) {
  return (
    <span className="inline-block text-end rtl:text-start" style={{ minWidth: `${room}ch` }}>
      {words}
    </span>
  );
}

interface UsageBreakdownProps {
  readonly speak: Speak;
  readonly title: string;
  readonly lines: readonly Line[];
  readonly measure: Measure;
  /** Whether the rows are applications, which tell how long the agent worked. */
  readonly timed: boolean;
}

export function UsageBreakdown({ speak, title, lines, measure, timed }: UsageBreakdownProps) {
  const { t, locale } = speak;
  const cost = measure === "cost";
  const credited = lines.some(({ figures }) => figures.credits !== null);
  const used = credited ? t("usage.used") : t("usage.tokens");
  const turns = lines.map(({ figures }) => count(figures.turns, locale));
  const room = Math.max(0, ...turns.map(({ length }) => length));
  const heads = [
    ...(timed && !cost ? [t("usage.worked")] : []),
    t("usage.turns"),
    ...(cost ? [t("usage.paid"), t("usage.listed")] : [used]),
  ];
  const cells = ({ figures, worked }: Line): readonly ReactNode[] => [
    ...(timed && !cost ? [worked ?? t("usage.workedUnknown")] : []),
    <Digits key="turns" words={count(figures.turns, locale)} room={room} />,
    ...(cost
      ? [
          paidWords(speak, figures),
          figures.listed === null ? t("usage.none") : dollars(figures.listed, locale),
        ]
      : [amountWords(speak, figures)]),
  ];
  return (
    <table data-part="usage-breakdown" className="w-full text-small">
      <caption className="sr-only">{title}</caption>
      <thead>
        <tr className="border-b border-line text-ink-muted">
          <th scope="col" className="w-2/5 px-4 py-2 text-start align-top font-medium">
            {title}
          </th>
          {heads.map((head) => (
            <th key={head} scope="col" className="px-4 py-2 text-end align-top font-medium">
              {head}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {lines.map((line) => (
          <tr key={line.key}>
            <th scope="row" className="px-4 py-2 text-start align-top font-normal text-ink">
              {line.name}
            </th>
            {cells(line).map((cell, place) => (
              <td key={heads[place]} className="px-4 py-2 text-end align-top text-ink tabular-nums">
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
