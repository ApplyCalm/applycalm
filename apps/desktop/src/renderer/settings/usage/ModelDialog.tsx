// What is known of one model on the Usage page, and the person's own price for it where they pay by
// the token, as T3 Code's model dialog and custom model prices.
import { Button, Dialog, TextField } from "@applycalm/ui";
import { useEffect, useId, useRef, useState } from "react";
import type { Priced, UsagePrice } from "../../../shared/usage.ts";
import { count, dollars } from "../../format.ts";
import { providerName } from "../providers/provider-words.ts";
import type { Figures, ModelOf, Period } from "./figures.ts";
import {
  changedDraft,
  draftOf,
  heldDrafts,
  keepPrice,
  type PriceDraft,
  type PriceDrafts,
  type Rate,
  RATES,
  readPrices,
  type Typed,
} from "./price-form.ts";
import { UsageKinds } from "./UsageKinds.tsx";
import {
  amountWords,
  costFor,
  modelWords,
  paidWords,
  periodWords,
  priceWords,
  type Speak,
} from "./usage-words.ts";
import type { UsageActions } from "./use-usage.ts";

/** An account that pays for the model by the token, with the price the person set for it. */
export interface Payer {
  readonly of: Priced;
  readonly name: string;
  readonly price: UsagePrice | undefined;
}

interface ModelDialogProps {
  readonly speak: Speak;
  readonly of: ModelOf;
  /** Whose figures these are: a provider's, or one account's. */
  readonly name: string;
  readonly figures: Figures;
  /** The period the figures are of. */
  readonly days: Period;
  /** Those whose price counts. With several of them, each is opened for itself. */
  readonly payers: readonly Payer[];
  readonly actions: Pick<UsageActions, "setUsagePrice" | "dropUsagePrice">;
  readonly onPayer: (of: Priced) => void;
  readonly onClose: () => void;
}

interface PriceFieldsProps {
  readonly speak: Speak;
  /** Whose price it is, as another account's fields start with that account's own. */
  readonly of: string;
  readonly typed: Typed;
  readonly wrong: readonly Rate[];
  readonly onType: (rate: Rate, value: string) => void;
  /** Undefined where the person set no price. */
  readonly onDrop: (() => void) | undefined;
}

function PriceFields({ speak: { t }, of, typed, wrong, onType, onDrop }: PriceFieldsProps) {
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
            key={`${of} ${rate}`}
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

/** The price of each account that pays for the model, as no two of them need pay the same. */
function PayerPrices({
  speak,
  payers,
  onPayer,
}: Pick<ModelDialogProps, "speak" | "payers" | "onPayer">) {
  const { t } = speak;
  const id = useId();
  return (
    <section aria-label={t("usage.price.title")} className="flex flex-col gap-3">
      <h3 className="text-body font-medium text-ink">{t("usage.price.title")}</h3>
      <p className="text-small text-ink-muted">{t("usage.price.each")}</p>
      <ul className="flex flex-col divide-y divide-line">
        {payers.map(({ of, name, price }, place) => (
          <li key={of.account ?? ""} className="flex items-center justify-between gap-4 py-2">
            <span id={`${id}-${place}`} className="flex min-w-0 flex-col gap-1">
              <span className="text-body wrap-anywhere text-ink">{name}</span>
              <span className="text-small text-ink-muted">
                {price === undefined ? t("usage.noPrice") : priceWords(speak, price)}
              </span>
            </span>
            <Button size="small" aria-describedby={`${id}-${place}`} onClick={() => onPayer(of)}>
              {price === undefined ? t("usage.prices.set") : t("usage.prices.change")}
            </Button>
          </li>
        ))}
      </ul>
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

/** What the fields hold, for a save that ends later. Nothing once they or the dialog are gone. */
function useShown(typed: Typed | undefined) {
  const shownRef = useRef<Typed>(undefined);
  useEffect(() => {
    shownRef.current = typed;
    return () => {
      shownRef.current = undefined;
    };
  }, [typed]);
  return shownRef;
}

/** The one payer's price as it is typed, and what keeping it or dropping it came to. */
function usePrice(
  payer: Payer | undefined,
  { actions, onClose }: Pick<ModelDialogProps, "actions" | "onClose">,
) {
  const [drafts, setDrafts] = useState<PriceDrafts>(new Map());
  /** The account whose price could not be saved, as another one's fields can show by then. */
  const [failedOf, setFailedOf] = useState<string>();
  const held = payer === undefined ? drafts : heldDrafts(drafts, payer);
  if (held !== drafts) setDrafts(held);
  const draft = payer === undefined ? undefined : draftOf(held, payer);
  const shownRef = useShown(draft?.typed);
  if (payer === undefined || draft === undefined)
    return { failed: false, save: undefined, fields: undefined };
  const { of, typed, wrong } = draft;
  const keep = (change: () => Promise<void>) =>
    keepPrice(change, {
      isSame: () => shownRef.current === typed,
      close: onClose,
      failed: (failed) => setFailedOf((now) => (failed ? of : now === of ? undefined : now)),
    });
  const change = (by: (now: PriceDraft) => Partial<PriceDraft>) =>
    setDrafts((now) => changedDraft(now, payer, by));
  const save = () => {
    const read = readPrices(typed);
    if ("wrong" in read) return change(() => ({ wrong: read.wrong }));
    void keep(() => actions.setUsagePrice({ ...payer.of, ...read }));
  };
  const drop = () => void keep(() => actions.dropUsagePrice(payer.of));
  const onType = (rate: Rate, value: string) =>
    change((now) => ({
      typed: { ...now.typed, [rate]: value },
      wrong: now.wrong.filter((one) => one !== rate),
    }));
  const onDrop = payer.price === undefined ? undefined : drop;
  return { failed: failedOf === of, save, fields: { of, typed, wrong, onType, onDrop } };
}

export function ModelDialog(props: ModelDialogProps) {
  const { speak, of, name, figures, days, payers, onPayer, onClose } = props;
  const { t } = speak;
  const tool = providerName(t, of.provider);
  const { failed, save, fields } = usePrice(payers.length === 1 ? payers[0] : undefined, props);
  return (
    <Dialog
      open
      onClose={onClose}
      title={modelWords(t, of.model)}
      description={t("usage.toolIn", { name, period: periodWords(speak, days) })}
      footer={<Buttons speak={speak} onClose={onClose} onSave={save} />}
    >
      <Facts speak={speak} figures={figures} />
      {figures.tokens === null ? null : <UsageKinds speak={speak} figures={figures} tool={tool} />}
      {fields === undefined ? null : <PriceFields speak={speak} {...fields} />}
      {payers.length > 1 ? <PayerPrices speak={speak} payers={payers} onPayer={onPayer} /> : null}
      {failed ? (
        <p role="alert" className="text-small text-danger">
          {t("usage.notSaved")}
        </p>
      ) : null}
    </Dialog>
  );
}
