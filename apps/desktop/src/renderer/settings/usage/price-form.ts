// The prices the person types for a model, in US dollars for a million tokens, read as T3 Code reads
// its own (usagePriceForm.ts): a cache price left empty takes the price of what is read.
import type { UsagePrice } from "../../../shared/usage.ts";
import { latinDigits } from "@applycalm/core/profile-forms";

export const RATES = ["input", "output", "cacheRead", "cacheWrite"] as const;
export type Rate = (typeof RATES)[number];
export type Typed = Readonly<Record<Rate, string>>;
type Rates = Pick<UsagePrice, Rate>;

const MOST = 100_000;

export const typedOf = (price: Rates | undefined): Typed => ({
  input: price?.input.toString() ?? "",
  output: price?.output.toString() ?? "",
  cacheRead: price?.cacheRead.toString() ?? "",
  cacheWrite: price?.cacheWrite.toString() ?? "",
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
