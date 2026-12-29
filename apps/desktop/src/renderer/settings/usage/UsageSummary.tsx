import { count, dollars } from "../../format.ts";
import type { Figures, Measure, Period } from "./figures.ts";
import { amountWords, paidWords, periodWords, type Speak } from "./usage-words.ts";

interface UsageSummaryProps {
  readonly speak: Speak;
  readonly figures: Figures;
  readonly measure: Measure;
  readonly days: Period;
}

/** The sum of the period, how many turns made it, and what the sum leaves out. */
export function UsageSummary({ speak, figures, measure, days }: UsageSummaryProps) {
  const { t, locale } = speak;
  const { turns, untold, listed, tokens, credits, paid } = figures;
  const cost = measure === "cost";
  if (cost && !figures.onKeys)
    return (
      <div data-part="usage-summary" className="flex flex-col gap-1 text-small text-ink-muted">
        <p>{t("usage.noKeys")}</p>
        {listed === null ? null : <p>{t("usage.listedSum", { cost: dollars(listed, locale) })}</p>}
      </div>
    );
  const both = !cost && tokens !== null && credits !== null;
  const known = cost ? paid !== null : tokens !== null || credits !== null;
  const said = [
    t("usage.turnsIn", { count: turns, n: count(turns, locale), period: periodWords(speak, days) }),
    ...(both
      ? [t("usage.creditsToo", { credits: amountWords(speak, { ...figures, tokens: null }) })]
      : []),
    ...(!cost && untold > 0
      ? [t("usage.untoldTurns", { count: untold, n: count(untold, locale) })]
      : []),
    ...(cost && listed !== null ? [t("usage.listedSum", { cost: dollars(listed, locale) })] : []),
    ...(cost && figures.unpriced > 0 ? [t("usage.unpricedSum")] : []),
  ];
  return (
    <div data-part="usage-summary" className="flex flex-col gap-1">
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-title font-medium text-ink tabular-nums">
          {cost
            ? paidWords(speak, figures)
            : amountWords(speak, both ? { ...figures, credits: null } : figures)}
        </span>
        {known ? (
          <span className="text-body text-ink-muted">
            {cost
              ? t("usage.paidOnKeys")
              : tokens === null
                ? null
                : t("usage.tokensUsed", { count: tokens })}
          </span>
        ) : null}
      </p>
      {said.map((words) => (
        <p key={words} className="text-small text-ink-muted">
          {words}
        </p>
      ))}
    </div>
  );
}
