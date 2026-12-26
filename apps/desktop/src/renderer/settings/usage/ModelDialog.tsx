// What is known of one model on the Usage page, and the person's own price for it where they pay by
// the token, as T3 Code's model dialog and custom model prices.
import { Button, Dialog, TextField } from "@applycalm/ui";
import { useState } from "react";
import type { Priced, UsagePrice } from "../../../shared/usage.ts";
import { count, dollars } from "../../format.ts";
import { providerName } from "../providers/provider-words.ts";
import type { Figures, Period } from "./figures.ts";
import { type Rate, RATES, readPrices, type Typed, typedOf } from "./price-form.ts";
import { UsageKinds } from "./UsageKinds.tsx";
import {
  amountWords,
  costFor,
  modelWords,
  paidWords,
  periodWords,
  type Speak,
} from "./usage-words.ts";
import type { UsageActions } from "./use-usage.ts";

interface ModelDialogProps {
  readonly speak: Speak;
  readonly of: Priced;
  readonly figures: Figures;
  /** The period the figures are of. */
  readonly days: Period;
  /** The price the person set, if they did. */
  readonly price: UsagePrice | undefined;
  /** Whether the person pays for this model by the token, so a price of theirs counts. */
  readonly own: boolean;
  readonly actions: Pick<UsageActions, "setUsagePrice" | "dropUsagePrice">;
  readonly onClose: () => void;
}

interface PriceFieldsProps {
  readonly speak: Speak;
  readonly typed: Typed;
  readonly wrong: readonly Rate[];
  readonly onType: (rate: Rate, value: string) => void;
  /** Undefined where the person set no price. */
  readonly onDrop: (() => void) | undefined;
}

function PriceFields({ speak: { t }, typed, wrong, onType, onDrop }: PriceFieldsProps) {
  const names: Record<Rate, string> = {
    input: t("usage.price.input"),
    output: t("usage.price.output"),
    cacheRead: t("usage.price.cacheRead"),
    cacheWrite: t("usage.price.cacheWrite"),
  };
  return (
    <section aria-label={t("usage.price.title")} className="flex flex-col gap-3">
      <h3 className="text-body font-medium text-ink">{t("usage.price.title")}</h3>
      <p className="text-small text-ink-muted">{t("usage.price.description")}</p>
      <div className="grid grid-cols-2 gap-3">
        {RATES.map((rate) => (
          <TextField
            key={rate}
            label={names[rate]}
            defaultValue={typed[rate]}
            error={wrong.includes(rate) ? t("usage.price.wrong") : undefined}
            onChange={(value) => onType(rate, value)}
          />
        ))}
      </div>
      {onDrop === undefined ? null : (
        <Button kind="remove" size="small" className="self-start" onClick={onDrop}>
          {t("usage.price.drop")}
        </Button>
      )}
    </section>
  );
}

/** How often the model worked, what it used and what that cost, each with its name. */
function facts(speak: Speak, figures: Figures) {
  const { t, locale } = speak;
  const { paid, listed, paidRate, listedRate, paidTokens, listedTokens } = figures;
  const costOf = (cost: number | null, tokens: number | null, words: string) =>
    cost === null || tokens === null ? words : costFor(speak, cost, tokens);
  // A rate stands only beside the tokens it is of, as not every run told its cost.
  const rateOf = (name: string, rate: number | null, tokens: number | null) =>
    rate === null || tokens === null ? [] : [{ name, value: dollars(rate, locale) }];
  return [
    { name: t("usage.turns"), value: count(figures.turns, locale) },
    { name: t("usage.used"), value: amountWords(speak, figures) },
    ...(figures.onKeys
      ? [{ name: t("usage.paid"), value: costOf(paid, paidTokens, paidWords(speak, figures)) }]
      : []),
    ...rateOf(t("usage.paidPerMillion"), paidRate, paidTokens),
    ...(listed === null
      ? []
      : [
          {
            name: t("usage.listed"),
            value: costOf(listed, listedTokens, dollars(listed, locale)),
          },
        ]),
    ...rateOf(t("usage.listedPerMillion"), listedRate, listedTokens),
  ];
}

function Facts({ speak, figures }: Pick<ModelDialogProps, "speak" | "figures">) {
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-4">
      {facts(speak, figures).map(({ name, value }) => (
        <div key={name} className="flex flex-col gap-1">
          <dt className="text-small text-ink-muted">{name}</dt>
          <dd className="text-body font-medium text-ink tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

interface ButtonsProps {
  readonly speak: Speak;
  readonly onClose: () => void;
  /** Undefined where no price of theirs would count. */
  readonly onSave: (() => void) | undefined;
}

function Buttons({ speak: { t }, onClose, onSave }: ButtonsProps) {
  return (
    <>
      <Button onClick={onClose}>{t("usage.close")}</Button>
      {onSave === undefined ? null : (
        <Button kind="main" onClick={onSave}>
          {t("usage.price.save")}
        </Button>
      )}
    </>
  );
}

export function ModelDialog(props: ModelDialogProps) {
  const { speak, of, figures, days, price, own, actions, onClose } = props;
  const { t } = speak;
  const tool = providerName(t, of.provider);
  const [typed, setTyped] = useState<Typed>(() => typedOf(price));
  const [wrong, setWrong] = useState<readonly Rate[]>([]);
  const [failed, setFailed] = useState(false);
  const keep = async (change: () => Promise<void>) => {
    setFailed(false);
    try {
      await change();
      onClose();
    } catch (error) {
      console.error(error);
      setFailed(true);
    }
  };
  const save = () => {
    const read = readPrices(typed);
    if ("wrong" in read) return setWrong(read.wrong);
    void keep(() => actions.setUsagePrice({ ...of, ...read }));
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={modelWords(t, of.model)}
      description={t("usage.toolIn", { name: tool, period: periodWords(t, days) })}
      footer={<Buttons speak={speak} onClose={onClose} onSave={own ? save : undefined} />}
    >
      <Facts speak={speak} figures={figures} />
      {figures.tokens === null ? null : <UsageKinds speak={speak} figures={figures} tool={tool} />}
      {own ? (
        <PriceFields
          speak={speak}
          typed={typed}
          wrong={wrong}
          onDrop={
            price === undefined ? undefined : () => void keep(() => actions.dropUsagePrice(of))
          }
          onType={(rate, value) => {
            setTyped((was) => ({ ...was, [rate]: value }));
            setWrong((was) => was.filter((one) => one !== rate));
          }}
        />
      ) : null}
      {failed ? (
        <p role="alert" className="text-small text-danger">
          {t("usage.notSaved")}
        </p>
      ) : null}
    </Dialog>
  );
}
