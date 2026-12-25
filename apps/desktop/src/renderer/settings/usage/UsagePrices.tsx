// The models the person pays for by the token: each with the price they set, or without one.
import { Button } from "@applycalm/ui";
import type { Priced, UsagePrice } from "../../../shared/usage.ts";
import { dollars } from "../../format.ts";
import { SettingsRow } from "../providers/SettingsRow.tsx";
import { SettingsSection } from "../SettingsSection.tsx";
import { ProviderMark } from "./UsageProviders.tsx";
import type { Speak } from "./usage-words.ts";

interface UsagePricesProps {
  readonly speak: Speak;
  readonly prices: readonly UsagePrice[];
  /** The models used in the period whose cost no one told. */
  readonly unpriced: readonly Priced[];
  readonly onModel: (of: Priced) => void;
}

const nameOf = ({ provider, model }: Priced) => (
  <span className="flex items-center gap-2">
    <ProviderMark provider={provider} />
    <bdi className="wrap-anywhere">{model}</bdi>
  </span>
);

export function UsagePrices({ speak, prices, unpriced, onModel }: UsagePricesProps) {
  const { t, locale } = speak;
  if (prices.length + unpriced.length === 0) return null;
  const row = (of: Priced, words: string, button: string) => (
    <SettingsRow
      key={`${of.provider} ${of.model}`}
      heading="h3"
      title={nameOf(of)}
      description={words}
      control={
        <Button size="small" onClick={() => onModel({ provider: of.provider, model: of.model })}>
          {button}
        </Button>
      }
    />
  );
  return (
    <SettingsSection title={t("usage.prices.title")} description={t("usage.prices.description")}>
      {unpriced.map((of) => row(of, t("usage.prices.unset"), t("usage.prices.set")))}
      {prices.map((price) =>
        row(
          price,
          t("usage.prices.is", {
            read: dollars(price.input, locale),
            written: dollars(price.output, locale),
          }),
          t("usage.prices.change"),
        ),
      )}
    </SettingsSection>
  );
}
