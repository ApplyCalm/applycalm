// Settings' Usage: what each AI used, by day, provider, account, model and application, and the
// limits their tools told of, after T3 Code's Usage page. Every number is a tool's own.
import { ChoiceGroup } from "@applycalm/ui";
import { type ComponentProps, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CodexAccount, Settings } from "../../../shared/settings.ts";
import type { Priced, UsageRow } from "../../../shared/usage.ts";
import { useLocale } from "../../i18n.ts";
import { SettingsSection } from "../SettingsSection.tsx";
import { columnsOf } from "./columns.ts";
import { bucketsOf, figuresOf, type Group, groupsOf, type Measure } from "./figures.ts";
import { ModelDialog } from "./ModelDialog.tsx";
import {
  accountLines,
  dayLines,
  modelLines,
  UsageBreakdown,
  workLines,
} from "./UsageBreakdown.tsx";
import { UsageChart } from "./UsageChart.tsx";
import { UsageFilters } from "./UsageFilters.tsx";
import { UsageKeeping } from "./UsageKeeping.tsx";
import { UsageKinds } from "./UsageKinds.tsx";
import { UsageLimits } from "./UsageLimits.tsx";
import { UsagePrices } from "./UsagePrices.tsx";
import { UsageProviders } from "./UsageProviders.tsx";
import { UsageSummary } from "./UsageSummary.tsx";
import type { Speak } from "./usage-words.ts";
import { type ReadUsage, type UsageActions, useUsage } from "./use-usage.ts";
import { type UsageView, useUsageView } from "./view.ts";

interface ShownProps {
  readonly speak: Speak;
  readonly read: ReadUsage;
  readonly view: UsageView;
  readonly change: (changes: Partial<UsageView>) => void;
}

/** The rows of the providers the person counts in, as the chart and the tables take them. */
function countedIn({ rows, prices, days, now }: ReadUsage, view: UsageView, measure: Measure) {
  const providers = groupsOf(rows, prices, "provider", measure);
  const counted = providers.filter(({ of }) => !view.without.includes(of.provider));
  return {
    providers,
    rows: counted.flatMap((group) => group.rows),
    columns: columnsOf(bucketsOf(days, now), counted, prices),
  };
}

/** The sum, each provider's part, the chart and the kinds of tokens. */
function Sums({ speak, read, view, change }: ShownProps) {
  const measure = view.measure === "cost" ? "cost" : "tokens";
  const { providers, rows, columns } = countedIn(read, view, measure);
  const figures = figuresOf(rows, read.prices);
  const drawn = measure === "tokens" ? (figures.tokens ?? 0) > 0 : (figures.paid ?? 0) > 0;
  if (read.rows.length === 0)
    return <p className="px-4 py-3 text-small text-ink-muted">{speak.t("usage.empty")}</p>;
  return (
    <>
      <div className="flex flex-col gap-4 px-4 py-3">
        <UsageSummary speak={speak} figures={figures} measure={measure} days={read.days} />
        <UsageProviders
          speak={speak}
          providers={providers}
          without={view.without}
          measure={measure}
          onWithout={(without) => change({ without })}
        />
      </div>
      {drawn ? (
        <UsageChart speak={speak} columns={columns} days={read.days} measure={measure} />
      ) : null}
      {measure === "tokens" && figures.tokens !== null ? (
        <div className="flex flex-col gap-2 px-4 py-3">
          <h3 className="text-body font-medium text-ink">{speak.t("usage.kinds.title")}</h3>
          <UsageKinds speak={speak} figures={figures} />
        </div>
      ) : null}
    </>
  );
}

interface BreakdownProps extends ShownProps {
  readonly accounts: readonly CodexAccount[];
  readonly onModel: (of: Priced) => void;
}

function Breakdown({ speak, read, view, change, accounts, onModel }: BreakdownProps) {
  const { t } = speak;
  const measure = view.measure === "cost" ? "cost" : "tokens";
  const { rows, columns } = countedIn(read, view, measure);
  if (rows.length === 0) return null;
  const { by } = view;
  const groups = (of: Exclude<UsageView["by"], "day">): readonly Group[] =>
    groupsOf(rows, read.prices, of, measure);
  const lines = {
    model: () => modelLines(speak, groups("model"), onModel),
    application: () => workLines(speak, groups("application"), read.applications),
    account: () => accountLines(speak, groups("account"), accounts),
    day: () => dayLines(speak, columns, read.days),
  };
  const names = {
    model: t("usage.by.model"),
    application: t("usage.by.application"),
    account: t("usage.by.account"),
    day: read.days === 1 ? t("usage.hour") : t("usage.day"),
  };
  return (
    <SettingsSection
      title={t("usage.by.title")}
      action={
        <ChoiceGroup
          hideLabel
          label={t("usage.by.label")}
          value={by}
          choices={[
            { value: "model", label: names.model },
            { value: "application", label: names.application },
            { value: "account", label: names.account },
            { value: "day", label: names.day },
          ]}
          onChange={(next) => change({ by: next })}
        />
      }
    >
      <UsageBreakdown
        speak={speak}
        title={names[by]}
        lines={lines[by]()}
        measure={measure}
        timed={by === "application"}
      />
    </SettingsSection>
  );
}

const isOf =
  ({ provider, model }: Priced) =>
  (one: Pick<UsageRow, "provider" | "model">) =>
    one.provider === provider && one.model === model;

/** The models used on the person's own keys whose cost no one told. */
const unpricedOf = ({ rows, prices }: ReadUsage): readonly Priced[] =>
  groupsOf(rows, prices, "model", "cost")
    .filter(({ of, figures }) => figures.unpriced > 0 && of.model !== "")
    .map(({ of: { provider, model } }) => ({ provider, model }));

/** The first part of the page: what it counts, the choices and `children` under them. */
function Top({
  children,
  ...filters
}: ComponentProps<typeof UsageFilters> & { readonly children: ReactNode }) {
  const { t } = filters.speak;
  const limits = filters.view.measure === "limits";
  return (
    <SettingsSection
      title={t("usage.title")}
      description={limits ? t("usage.limits.description") : t("usage.description")}
    >
      <UsageFilters {...filters} />
      {children}
    </SettingsSection>
  );
}

interface UsagePageProps {
  /** Whether the section shows, which is when it reads the counts. */
  readonly visible: boolean;
  readonly settings: Settings;
  readonly actions: UsageActions;
}

export function UsagePage({ visible, settings, actions }: UsagePageProps) {
  const { t } = useTranslation();
  const speak = { t, locale: useLocale(), language: settings.language };
  const { view, change } = useUsageView();
  const read = useUsage(actions, view.days, visible);
  const [model, setModel] = useState<Priced | null>(null);
  const accounts = settings.codexAccounts ?? [];
  const section = (content: ReactNode) => (
    <Top speak={speak} view={view} change={change}>
      {content}
    </Top>
  );
  if (read === "reading") return section(null);
  if (read === "failed")
    return section(
      <p role="alert" className="px-4 py-3 text-small text-danger">
        {t("usage.readFailed")}
      </p>,
    );
  const shown = { speak, read, view, change };
  const ofModel = model === null ? [] : read.rows.filter(isOf(model));
  const price = model === null ? undefined : read.prices.find(isOf(model));
  return (
    <>
      {section(
        view.measure === "limits" ? (
          <UsageLimits speak={speak} limits={read.limits} accounts={accounts} />
        ) : (
          <Sums {...shown} />
        ),
      )}
      {view.measure === "limits" ? null : (
        <Breakdown {...shown} accounts={accounts} onModel={setModel} />
      )}
      {view.measure === "cost" ? (
        <UsagePrices
          speak={speak}
          prices={read.prices}
          unpriced={unpricedOf(read)}
          onModel={setModel}
        />
      ) : null}
      <UsageKeeping speak={speak} keptDays={read.keptDays} actions={actions} />
      {model === null ? null : (
        <ModelDialog
          speak={speak}
          of={model}
          figures={figuresOf(ofModel, read.prices)}
          days={read.days}
          price={price}
          own={model.model !== "" && (price !== undefined || ofModel.some(({ ownKey }) => ownKey))}
          actions={actions}
          onClose={() => setModel(null)}
        />
      )}
    </>
  );
}
