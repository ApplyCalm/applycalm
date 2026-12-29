import { ChoiceGroup } from "@applycalm/ui";
import { PERIODS } from "./figures.ts";
import { periodWords, type Speak } from "./usage-words.ts";
import type { UsageView } from "./view.ts";

interface UsageFiltersProps {
  readonly speak: Speak;
  readonly view: UsageView;
  readonly change: (changes: Partial<UsageView>) => void;
}

/** What the page measures, and over which time. */
export function UsageFilters({ speak, view, change }: UsageFiltersProps) {
  const { t } = speak;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <ChoiceGroup
        hideLabel
        label={t("usage.measure")}
        value={view.measure}
        choices={[
          { value: "tokens", label: t("usage.tokens") },
          { value: "cost", label: t("usage.cost") },
          { value: "limits", label: t("usage.limits.tab") },
        ]}
        onChange={(measure) => change({ measure })}
      />
      {view.measure === "limits" ? null : (
        <ChoiceGroup
          hideLabel
          label={t("usage.period.label")}
          value={String(view.days)}
          choices={PERIODS.map((days) => ({
            value: String(days),
            label: periodWords(speak, days),
          }))}
          onChange={(chosen) => {
            const days = PERIODS.find((one) => String(one) === chosen);
            if (days !== undefined) change({ days });
          }}
        />
      )}
    </div>
  );
}
