// The models the person pays for by the token: each with the price they set, or without one, once
// for each account that pays for it.
import { Button } from "@applycalm/ui";
import type { Priced, UsagePrice } from "../../../shared/usage.ts";
import { SettingsRow } from "../providers/SettingsRow.tsx";
import { SettingsSection } from "../SettingsSection.tsx";
import { ProviderMark } from "./UsageProviders.tsx";
import { accountWords, type Named, priceWords, type Speak } from "./usage-words.ts";

interface UsagePricesProps {
  readonly speak: Speak;
  readonly prices: readonly UsagePrice[];
  /** The models used in the period whose cost no one told. */
  readonly unpriced: readonly Priced[];
  readonly accounts: readonly Named[];
  readonly onModel: (of: Priced) => void;
}

export function UsagePrices({ speak, prices, unpriced, accounts, onModel }: UsagePricesProps) {
  const { t } = speak;
  const all = [...unpriced, ...prices];
  if (all.length === 0) return null;
  // With the provider's own accounts alone, the mark says whose price it is.
  const named = all.some(({ account }) => account !== null);
  const nameOf = (of: Priced) => (
    <span className="flex items-center gap-2">
      <ProviderMark provider={of.provider} />
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <bdi className="wrap-anywhere">{of.model}</bdi>
        {named ? (
          <span className="text-small font-normal wrap-anywhere text-ink-muted">
            {accountWords(t, of, accounts)}
          </span>
        ) : null}
      </span>
    </span>
  );
  const row = (of: Priced, words: string, button: string) => {
    const { provider, account, model } = of;
    return (
      <SettingsRow
        key={`${provider} ${account ?? ""} ${model}`}
        heading="h3"
        title={nameOf(of)}
        description={words}
        control={
          <Button size="small" onClick={() => onModel({ provider, account, model })}>
            {button}
          </Button>
        }
      />
    );
  };
  return (
    <SettingsSection title={t("usage.prices.title")} description={t("usage.prices.description")}>
      {unpriced.map((of) => row(of, t("usage.prices.unset"), t("usage.prices.set")))}
      {prices.map((price) => row(price, priceWords(speak, price), t("usage.prices.change")))}
    </SettingsSection>
  );
}
