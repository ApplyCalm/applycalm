// What the Usage page makes of the counts: its periods, sums, groups and the chart's scale. A count
// no tool told stays apart from a zero, and what the person pays from a figure at API prices.
import type { AccountLimits } from "../../../shared/limits.ts";
import type { Priced, UsagePrice, UsageRow } from "../../../shared/usage.ts";

/** T3 Code's periods, in days. */
export const PERIODS = [1, 7, 30, 90] as const;
export type Period = (typeof PERIODS)[number];
export type Measure = "tokens" | "cost";
/** A payer is one account with one model, as each account has a price of its own. */
export type GroupBy = "model" | "application" | "account" | "provider" | "payer";

/** One column of the chart, from and to in milliseconds. */
export interface Bucket {
  readonly from: number;
  readonly to: number;
}

const HOUR = 3_600_000;

/** The last 24 hours by the clock's hours, the first from where it is 24 hours ago. */
function hoursOf(now: Date): readonly Bucket[] {
  // Counted in time gone by, as an hour of the clock comes twice or never where the clocks change.
  const begun = now.getMinutes() * 60_000 + now.getSeconds() * 1000 + now.getMilliseconds();
  const hour = now.getTime() - begun;
  return Array.from({ length: 25 }, (_, index) => ({
    from: Math.max(now.getTime() - 24 * HOUR, hour - (24 - index) * HOUR),
    to: hour - (23 - index) * HOUR,
  }));
}

/** The columns of the last `days`: the hours of one day, or whole days of the person's calendar. */
export function bucketsOf(days: Period, now: Date): readonly Bucket[] {
  if (days === 1) return hoursOf(now);
  const edge = (back: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - back).getTime();
  return Array.from({ length: days }, (_, index) => ({
    from: edge(days - 1 - index),
    to: edge(days - 2 - index),
  }));
}

export const periodStart = (days: Period, now: Date): number =>
  bucketsOf(days, now)[0]?.from ?? now.getTime();

/** Tokens by kind. No token is in two of them, and one no tool told of is null. */
export interface Kinds {
  readonly input: number | null;
  readonly cacheRead: number | null;
  readonly cacheWrite: number | null;
  readonly thinking: number | null;
  /** What a model wrote besides its thinking, or all of it from a tool that does not tell them apart. */
  readonly written: number | null;
}

export interface Figures {
  readonly turns: number;
  /** The turns whose tool told no count at all. */
  readonly untold: number;
  readonly kinds: Kinds;
  /** Null when no tool told of any. */
  readonly tokens: number | null;
  /** Whether some of the thinking is in `written`. */
  readonly thinkingHidden: boolean;
  /** Whether a tool that told its tokens left out what it read from the cache or saved to it. */
  readonly cacheHidden: boolean;
  readonly credits: number | null;
  /** What work on the person's own API keys cost, in US dollars, as far as a price is known. */
  readonly paid: number | null;
  /** What the tools say other work would cost at API prices. No one pays it as such. */
  readonly listed: number | null;
  /** What a million tokens cost, by the runs that told both, or null where none did. */
  readonly paidRate: number | null;
  readonly listedRate: number | null;
  /** The tokens each cost is for, or null where a part of it came with no count of them. */
  readonly paidTokens: number | null;
  readonly listedTokens: number | null;
  /** Whether some of the work was on an API key of the person's. */
  readonly onKeys: boolean;
  /** The models used on an own key whose cost no one told and whose price is not set. */
  readonly unpriced: number;
}

const total = (values: readonly (number | null)[]): number =>
  values.reduce<number>((sum, value) => sum + (value ?? 0), 0);

/** The sum of the known values, or null when none is known. */
const known = (values: readonly (number | null)[]): number | null =>
  values.every((value) => value === null) ? null : total(values);

/** A model as one account uses it, or with no account named, as all of them do. */
export type ModelOf = Pick<Priced, "provider" | "model"> & Partial<Pick<Priced, "account">>;

export const isOf =
  ({ provider, model, account }: ModelOf) =>
  (one: Priced): boolean =>
    one.provider === provider &&
    one.model === model &&
    (account === undefined || one.account === account);

/** The accounts that pay for a model by the token: with a key in `rows`, or a price kept. */
export function payersOf(
  { rows, prices }: { readonly rows: readonly UsageRow[]; readonly prices: readonly UsagePrice[] },
  of: ModelOf,
): readonly Priced["account"][] {
  // A run that named no model has nothing to set a price for.
  if (of.model === "") return [];
  const paying = [...rows.filter(({ ownKey }) => ownKey), ...prices].filter(isOf(of));
  return [...new Set(paying.map(({ account }) => account))].toSorted(
    (one, other) => Number(one !== null) - Number(other !== null),
  );
}

/** What the person paid for `row`: their own price first, else what the tool said. */
function paidFor(row: UsageRow, prices: readonly UsagePrice[]): number | null {
  if (!row.ownKey) return null;
  const price = prices.find(isOf(row));
  if (price === undefined || row.input === null) return row.costUsd;
  const { input, cacheRead, cacheWrite, output } = row;
  const kinds = [
    input * price.input,
    (cacheRead ?? 0) * price.cacheRead,
    (cacheWrite ?? 0) * price.cacheWrite,
    (output ?? 0) * price.output,
  ];
  return total(kinds) / 1_000_000;
}

const tokensIn = ({ input, cacheRead, cacheWrite, output }: UsageRow): number | null =>
  input === null ? null : total([input, cacheRead, cacheWrite, output]);

/** The cost of a million tokens over the rows `cost` knows one for. */
function rateOf(rows: readonly UsageRow[], cost: (row: UsageRow) => number | null): number | null {
  const both = rows.filter((row) => tokensIn(row) !== null && cost(row) !== null);
  const tokens = total(both.map(tokensIn));
  return tokens === 0 ? null : (total(both.map(cost)) / tokens) * 1_000_000;
}

/** The tokens of the rows `cost` knows one for, or null where one of them has no count. */
function tokensFor(
  rows: readonly UsageRow[],
  cost: (row: UsageRow) => number | null,
): number | null {
  const tokens = rows.filter((row) => cost(row) !== null).map(tokensIn);
  return tokens.length === 0 || tokens.includes(null) ? null : total(tokens);
}

/** What the tool says `row` would cost at API prices, where the person pays another way. */
const listedFor = (row: UsageRow): number | null => (row.ownKey ? null : row.costUsd);

const modelKey = ({ provider, model }: UsageRow) => `${provider} ${model}`;

const turnsOf = (rows: readonly UsageRow[]): number => new Set(rows.map(({ turn }) => turn)).size;

export function figuresOf(rows: readonly UsageRow[], prices: readonly UsagePrice[]): Figures {
  const of = (pick: (row: UsageRow) => number | null) => known(rows.map(pick));
  const thinking = of(({ reasoning }) => reasoning);
  const output = of((row) => row.output);
  const kinds = {
    input: of(({ input }) => input),
    cacheRead: of(({ cacheRead }) => cacheRead),
    cacheWrite: of(({ cacheWrite }) => cacheWrite),
    thinking,
    written: output === null ? null : output - (thinking ?? 0),
  };
  const paid = (row: UsageRow) => paidFor(row, prices);
  const told = rows.filter(({ input: tokens, credits }) => tokens !== null || credits !== null);
  const unpriced = rows.filter((row) => row.ownKey && row.input !== null && paid(row) === null);
  return {
    turns: turnsOf(rows),
    untold: turnsOf(rows) - turnsOf(told),
    kinds,
    tokens: rows.some((row) => row.input !== null) ? total(Object.values(kinds)) : null,
    thinkingHidden: rows.some((row) => row.output !== null && row.reasoning === null),
    cacheHidden: rows.some(
      (row) => row.input !== null && (row.cacheRead === null || row.cacheWrite === null),
    ),
    credits: of(({ credits }) => credits),
    paid: of(paid),
    listed: of(listedFor),
    paidRate: rateOf(rows, paid),
    listedRate: rateOf(rows, listedFor),
    paidTokens: tokensFor(rows, paid),
    listedTokens: tokensFor(rows, listedFor),
    onKeys: rows.some(({ ownKey }) => ownKey),
    unpriced: new Set(unpriced.map(modelKey)).size,
  };
}

/** What the chart and the bars go by, or null where no one told it. */
export const knownOf = ({ tokens, paid }: Figures, measure: Measure): number | null =>
  measure === "tokens" ? tokens : paid;

/** The same as a height or a place in an order, where what is not known comes last. */
export const measured = (figures: Figures, measure: Measure): number =>
  knownOf(figures, measure) ?? 0;

export interface Group {
  readonly key: string;
  /** One of its rows, for the names it shares with the others. */
  readonly of: UsageRow;
  readonly rows: readonly UsageRow[];
  readonly figures: Figures;
}

const KEYS: Record<GroupBy, (row: UsageRow) => string> = {
  provider: ({ provider }) => provider,
  model: modelKey,
  account: ({ provider, account }) => `${provider} ${account ?? ""}`,
  payer: ({ provider, account, model }) => `${provider} ${account ?? ""} ${model}`,
  application: ({ work, application }) =>
    work === "cv" ? "cv" : application === null ? "deleted" : String(application),
};

/** The rows by `by`, the most used first, then the one with the most turns. */
export function groupsOf(
  rows: readonly UsageRow[],
  prices: readonly UsagePrice[],
  by: GroupBy,
  measure: Measure,
): readonly Group[] {
  return [...Map.groupBy(rows, KEYS[by])]
    .flatMap(([key, own]) => {
      const [of] = own;
      return of === undefined ? [] : [{ key, of, rows: own, figures: figuresOf(own, prices) }];
    })
    .toSorted(
      (one, other) =>
        measured(other.figures, measure) - measured(one.figures, measure) ||
        other.figures.turns - one.figures.turns ||
        one.key.localeCompare(other.key, "en"),
    );
}

/** The numbers beside the chart's lines, from zero to a round one no column is over. */
export function heightsOf(values: readonly number[]): readonly number[] {
  const top = Math.max(0, ...values);
  if (top === 0) return [0];
  const size = 10 ** Math.floor(Math.log10(top / 3));
  const step = [1, 2, 5, 10].map((one) => one * size).find((one) => top / one <= 4) ?? top;
  // Rounded, as 0.1 times 3 is not quite 0.3.
  const line = (index: number) => Number((index * step).toPrecision(12));
  return Array.from({ length: Math.ceil(Number((top / step).toPrecision(12))) + 1 }, (_, index) =>
    line(index),
  );
}

type Window = Pick<AccountLimits["windows"][number], "minutes" | "usedPercent" | "resetsAt">;
export type Pace = "ahead" | "on" | "under";

/** The points of a limit between its use and the time gone that still read as even, T3 Code's. */
const EVEN = 5;

/** The share of the time of `window` that has gone, in percent, or null when no one told it. */
export function elapsedOf({ minutes, resetsAt }: Window, now: Date): number | null {
  if (minutes === null || resetsAt === undefined) return null;
  const left = (new Date(resetsAt).getTime() - now.getTime()) / 60_000;
  return Math.min(100, Math.max(0, ((minutes - left) / minutes) * 100));
}

/** Whether the use so far runs out before the limit resets, if it goes on like this. */
export function paceOf(window: Window, now: Date): Pace | null {
  const elapsed = elapsedOf(window, now);
  if (elapsed === null) return null;
  const over = window.usedPercent - elapsed;
  if (over > EVEN) return "ahead";
  return over < -EVEN ? "under" : "on";
}
