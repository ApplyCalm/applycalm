// The prices the person types for a model, in US dollars for a million tokens, read as T3 Code reads
// its own (usagePriceForm.ts): a cache price left empty takes the price of what is read.
import type { Priced, UsagePrice } from "../../../shared/usage.ts";
import { latinDigits } from "@applycalm/core/profile-forms";

export const RATES = ["input", "output", "cacheRead", "cacheWrite"] as const;
export type Rate = (typeof RATES)[number];
export type Typed = Readonly<Record<Rate, string>>;
type Rates = Pick<UsagePrice, Rate>;

const MOST = 100_000;

/** A price as a person types it. A small number writes itself as "2.5e-7", which nobody does. */
function written(rate: number | undefined): string {
  if (rate === undefined) return "";
  const [digits = "", places] = String(rate).split("e-");
  if (places === undefined) return digits;
  return `0.${"0".repeat(Number(places) - 1)}${digits.replace(".", "")}`;
}

export const typedOf = (price: Rates | undefined): Typed => ({
  input: written(price?.input),
  output: written(price?.output),
  cacheRead: written(price?.cacheRead),
  cacheWrite: written(price?.cacheWrite),
});

/** A comma before three digits, which parts thousands for some and decimals for others. */
const EITHER = /^[1-9]\d{0,2},\d{3}$/;

/** A price as a number, "empty" for none, or "wrong" for what is no price. */
function rateOf(text: string): number | "empty" | "wrong" {
  const typed = latinDigits(text).trim();
  if (EITHER.test(typed)) return "wrong";
  const clean = typed.replace(/[,٫]/, ".");
  if (clean === "") return "empty";
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(clean)) return "wrong";
  const value = Number(clean);
  return value <= MOST ? value : "wrong";
}

/** The prices typed, or the fields that hold none: each of them once `typed` is wrong. */
export function readPrices(typed: Typed): Rates | { readonly wrong: readonly Rate[] } {
  const read = {
    input: rateOf(typed.input),
    output: rateOf(typed.output),
    cacheRead: rateOf(typed.cacheRead),
    cacheWrite: rateOf(typed.cacheWrite),
  };
  const { input, output } = read;
  const cacheRead = read.cacheRead === "empty" ? input : read.cacheRead;
  const cacheWrite = read.cacheWrite === "empty" ? input : read.cacheWrite;
  if (
    typeof input === "number" &&
    typeof output === "number" &&
    typeof cacheRead === "number" &&
    typeof cacheWrite === "number"
  )
    return { input, output, cacheRead, cacheWrite };
  const needed = (rate: Rate) => rate === "input" || rate === "output";
  return {
    wrong: RATES.filter(
      (rate) => read[rate] === "wrong" || (needed(rate) && read[rate] === "empty"),
    ),
  };
}

/** What the person typed for one account, and the fields that hold no price. */
export interface PriceDraft {
  readonly typed: Typed;
  readonly wrong: readonly Rate[];
}

/** The drafts of a dialog, each by its account, as the one that pays can change while it is open. */
export type PriceDrafts = ReadonlyMap<string, PriceDraft>;

interface Draftable {
  readonly of: Priced;
  readonly price: Rates | undefined;
}

const keyOf = ({ of }: Draftable): string => of.account ?? "own";

/** The draft of that account, which starts with its own price, and what tells it from another's. */
export function draftOf(drafts: PriceDrafts, payer: Draftable) {
  const key = keyOf(payer);
  return { of: key, ...(drafts.get(key) ?? { typed: typedOf(payer.price), wrong: [] }) };
}

/** The drafts with that account's changed. */
export function changedDraft(
  drafts: PriceDrafts,
  payer: Draftable,
  by: (now: PriceDraft) => Partial<PriceDraft>,
): PriceDrafts {
  const { of, ...now } = draftOf(drafts, payer);
  return new Map([...drafts, [of, { ...now, ...by(now) }]]);
}

/** The drafts once that account's fields show, as these keep what they first held. */
export const heldDrafts = (drafts: PriceDrafts, payer: Draftable): PriceDrafts =>
  drafts.has(keyOf(payer)) ? drafts : changedDraft(drafts, payer, () => ({}));

interface PriceDialog {
  /** Whether the dialog still shows what `change` keeps. */
  readonly isSame: () => boolean;
  readonly close: () => void;
  readonly failed: (failed: boolean) => void;
}

/**
 * Makes `change` and closes its dialog, unless the person closed it and may have another one open,
 * or it holds something newer by then.
 */
export async function keepPrice(change: () => Promise<void>, dialog: PriceDialog): Promise<void> {
  dialog.failed(false);
  try {
    await change();
    if (dialog.isSame()) dialog.close();
  } catch (error) {
    console.error(error);
    dialog.failed(true);
  }
}
