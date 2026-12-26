// The Usage page's chart: one column for each hour or day, in the reading direction. It draws the
// sum in one colour, and names each provider's part as the pointer rests on a column.
import { useState } from "react";
import { compact } from "../../format.ts";
import { providerName } from "../providers/provider-words.ts";
import type { Column } from "./columns.ts";
import { heightsOf, type Measure, measured, type Period } from "./figures.ts";
import { ProviderMark } from "./UsageProviders.tsx";
import { bucketWords, measureWords, type Speak } from "./usage-words.ts";

/** How far apart the names under the columns stand, so none runs into the next. */
const EVERY: Record<Period, number> = { 1: 4, 7: 1, 30: 5, 90: 15 };

interface UsageChartProps {
  readonly speak: Speak;
  readonly columns: readonly Column[];
  readonly days: Period;
  readonly measure: Measure;
}

function Tip({
  speak,
  column,
  days,
  measure,
}: Omit<UsageChartProps, "columns"> & { column: Column }) {
  return (
    <div className="flex w-56 flex-col gap-1 rounded-control border border-line bg-raised p-3 text-small shadow-menu">
      <p className="flex justify-between gap-4 text-ink-muted">
        <span>{bucketWords(column.bucket, days, speak.locale)}</span>
        <span className="font-medium text-ink tabular-nums">
          {column.figures.turns === 0
            ? speak.t("usage.nothing")
            : measureWords(speak, column.figures, measure)}
        </span>
      </p>
      {column.parts.map(({ of, figures }) => (
        <p key={of.provider} className="flex items-center gap-2">
          <ProviderMark provider={of.provider} />
          <span className="min-w-0 flex-1 truncate">{providerName(speak.t, of.provider)}</span>
          <span className="tabular-nums">{measureWords(speak, figures, measure)}</span>
        </p>
      ))}
    </div>
  );
}

/**
 * The same numbers in a table, for a screen reader, which the drawing is hidden from. A table takes
 * the width of its words whatever it is told, so what stands around it cuts that off.
 */
function ChartTable({ speak, columns, days, measure }: UsageChartProps) {
  const used = [...new Set(columns.flatMap(({ parts }) => parts.map(({ of }) => of.provider)))];
  return (
    <div className="sr-only">
      <table className="sr-only">
        <caption className="sr-only">{chartTitle(speak, days, measure)}</caption>
        <thead>
          <tr>
            <th scope="col" className="text-start">
              {days === 1 ? speak.t("usage.hour") : speak.t("usage.day")}
            </th>
            <th scope="col">{speak.t("usage.total")}</th>
            {used.map((provider) => (
              <th key={provider} scope="col">
                {providerName(speak.t, provider)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {columns
            .filter(({ figures }) => figures.turns > 0)
            .map(({ bucket, figures, parts }) => (
              <tr key={bucket.from}>
                <th scope="row" className="text-start">
                  {bucketWords(bucket, days, speak.locale)}
                </th>
                <td>{measureWords(speak, figures, measure)}</td>
                {used.map((provider) => {
                  const part = parts.find(({ of }) => of.provider === provider);
                  return (
                    <td key={provider}>
                      {part === undefined
                        ? speak.t("usage.nothing")
                        : measureWords(speak, part.figures, measure)}
                    </td>
                  );
                })}
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}

function chartTitle({ t }: Speak, days: Period, measure: Measure): string {
  if (measure === "tokens") return days === 1 ? t("usage.tokensByHour") : t("usage.tokensByDay");
  return days === 1 ? t("usage.costByHour") : t("usage.costByDay");
}

interface BarsProps {
  readonly columns: readonly Column[];
  readonly values: readonly number[];
  /** The value at the top of the drawing. */
  readonly top: number;
  /** The column the pointer rests on. */
  readonly over: number | null;
  readonly onOver: (over: number | null) => void;
}

/** The columns themselves, each as tall as the drawing to rest on, however little it holds. */
function Bars({ columns, values, top, over, onOver }: BarsProps) {
  return (
    <div className="absolute inset-0 flex gap-0.5" onPointerLeave={() => onOver(null)}>
      {values.map((value, index) => (
        <div
          key={columns[index]?.bucket.from}
          data-column={index}
          className={`flex min-w-0 flex-1 items-end justify-center ${over === index ? "bg-lit" : ""}`}
          onPointerEnter={() => onOver(index)}
        >
          <span
            className={`block w-full max-w-3 rounded-t-chip bg-link ${value > 0 ? "min-h-0.5" : ""}`}
            style={{ height: `${(value / top) * 100}%` }}
          />
        </div>
      ))}
    </div>
  );
}

/** The hours or days under the columns. */
function Names({ speak, columns, days }: Omit<UsageChartProps, "measure">) {
  return (
    <div className="col-start-2 flex gap-0.5 text-meta text-ink-muted tabular-nums">
      {columns.map(({ bucket }, index) => (
        <span key={bucket.from} className="flex min-w-0 flex-1 justify-center">
          {index % EVERY[days] === Math.floor(EVERY[days] / 2) ? (
            <span className="whitespace-nowrap">{bucketWords(bucket, days, speak.locale)}</span>
          ) : null}
        </span>
      ))}
    </div>
  );
}

export function UsageChart(props: UsageChartProps) {
  const { speak, columns, days, measure } = props;
  const [over, setOver] = useState<number | null>(null);
  const values = columns.map(({ figures }) => measured(figures, measure));
  const lines = heightsOf(values);
  const top = lines.at(-1) || 1;
  const shown = over === null ? undefined : columns[over];
  const at = over === null ? 0 : ((over + 0.5) / columns.length) * 100;
  const side = at < 50 ? { insetInlineStart: `${at}%` } : { insetInlineEnd: `${100 - at}%` };
  return (
    <div data-part="usage-chart" className="flex flex-col gap-3 px-4 py-3">
      <h3 className="text-body font-medium text-ink">{chartTitle(speak, days, measure)}</h3>
      <div aria-hidden="true" className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
        <div className="flex h-40 flex-col-reverse justify-between text-end text-meta text-ink-muted tabular-nums">
          {lines.map((line) => (
            <span key={line} className="flex h-0 items-center justify-end">
              {compact(line, speak.locale)}
            </span>
          ))}
        </div>
        <div className="relative h-40">
          <div className="absolute inset-0 flex flex-col-reverse justify-between">
            {lines.map((line) => (
              <span key={line} className="h-0 border-t border-line" />
            ))}
          </div>
          <Bars columns={columns} values={values} top={top} over={over} onOver={setOver} />
          {shown === undefined ? null : (
            <div className="pointer-events-none absolute top-0 z-10 px-3" style={side}>
              <Tip speak={speak} column={shown} days={days} measure={measure} />
            </div>
          )}
        </div>
        <Names speak={speak} columns={columns} days={days} />
      </div>
      <ChartTable {...props} />
    </div>
  );
}
