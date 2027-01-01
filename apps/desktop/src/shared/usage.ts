// What the person's AI used, for Settings' Usage page, and the calls the page makes for it. Counts
// alone, as core's usage.ts keeps them (T3_FEATURES §8).
import { Schema } from "effect";
import { StatusSchema } from "./applications.ts";
import { ShownAgentSchema } from "./shown-agent.ts";

const Count = Schema.NullOr(Schema.Int);

/** What one turn used of one model. A count the tool did not tell is null. */
const UsageRowSchema = Schema.Struct({
  turn: Schema.String,
  at: Schema.String,
  provider: ShownAgentSchema.fields.provider,
  /** The account or setup the person added, or null for the provider's own. */
  account: Schema.NullOr(Schema.String),
  work: Schema.Literals(["application", "cv"]),
  /** Null for a reading of CVs, and once the application is deleted. */
  application: Schema.NullOr(Schema.Int),
  /** Empty when neither the tool nor the person named one. */
  model: Schema.String,
  /** Read for the first time, so in no cache. */
  input: Count,
  cacheRead: Count,
  cacheWrite: Count,
  /** All the model wrote, its thinking too. */
  output: Count,
  reasoning: Count,
  /** The tool's own reckoning at API prices. Only with `ownKey` is it what the person pays. */
  costUsd: Schema.NullOr(Schema.Number),
  /** Kiro's unit, which it counts in place of tokens. */
  credits: Schema.NullOr(Schema.Number),
  ownKey: Schema.Boolean,
});
export type UsageRow = typeof UsageRowSchema.Type;

/** An application something was used for, and how long the agent worked on it in that time. */
const WorkedOnSchema = Schema.Struct({
  id: Schema.Int,
  company: Schema.NullOr(Schema.String),
  /** The person's own name for it, else the role. */
  role: Schema.NullOr(Schema.String),
  status: StatusSchema,
  agentMs: Schema.Int,
});
export type WorkedOn = typeof WorkedOnSchema.Type;

const Price = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 100_000 }));

/** The model whose price the person sets, for the one account that pays it. */
export const PricedSchema = Schema.Struct({
  provider: ShownAgentSchema.fields.provider,
  /** As in the counts, so null for the provider's own. */
  account: Schema.NullOr(Schema.NonEmptyString),
  model: Schema.NonEmptyString,
});
export type Priced = typeof PricedSchema.Type;

/** What the account pays for a million tokens on its API key, in US dollars. */
export const UsagePriceSchema = Schema.Struct({
  ...PricedSchema.fields,
  input: Price,
  cacheRead: Price,
  cacheWrite: Price,
  output: Price,
});
export type UsagePrice = typeof UsagePriceSchema.Type;

/** How long the counts can be kept, in days, or null for no end. */
export const KeptDaysSchema = Schema.NullOr(Schema.Literals([30, 92, 365]));
export type KeptDays = typeof KeptDaysSchema.Type;
export const USAGE_KEPT_DAYS: readonly KeptDays[] = [...KeptDaysSchema.members[0].literals, null];

/** The time the page reads the counts from, in milliseconds. */
export const UsageFromSchema = Schema.Int.check(
  Schema.isBetween({ minimum: 0, maximum: 8_640_000_000_000_000 }),
);

const UsageSchema = Schema.Struct({
  rows: Schema.Array(UsageRowSchema),
  applications: Schema.Array(WorkedOnSchema),
  prices: Schema.Array(UsagePriceSchema),
  keptDays: KeptDaysSchema,
});
export type Usage = typeof UsageSchema.Type;
export const parseUsage = Schema.decodeUnknownSync(UsageSchema);

/** The IPC channels of the Usage page. */
export const USAGE_CHANNELS = {
  get: "usage:get",
  keepFor: "usage:keep-for",
  clear: "usage:clear",
  setPrice: "usage:set-price",
  dropPrice: "usage:drop-price",
  changed: "usage:changed",
} as const;

/** What the page does with the counts, beside the other calls of the bridge. */
export interface UsageBridge {
  /** What was used from `from` on, in milliseconds, with the prices the person set. */
  readonly getUsage: (from: number) => Promise<Usage>;
  /** Keeps the counts for `days` from now on, and drops the older ones at once. */
  readonly keepUsageFor: (days: KeptDays) => Promise<void>;
  readonly clearUsage: () => Promise<void>;
  readonly setUsagePrice: (price: UsagePrice) => Promise<void>;
  readonly dropUsagePrice: (of: Priced) => Promise<void>;
  /** Tells that a turn used more, a tool told of a limit or the person changed what is kept. */
  readonly onUsageChanged: (listener: () => void) => () => void;
}
