// What an AI tool says a turn used, read only from the messages it sends anyway. The numbers are the
// tool's own: ApplyCalm counts no words and reckons no price (T3_FEATURES §8).
import { Schema } from "effect";

const Count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
export const Amount = Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0));

/** A count a tool sends. It may leave it out, or send it as null, when it has none. */
export const Counted = Count;
export const MaybeCounted = Schema.optionalKey(Schema.NullOr(Count));

/** Tokens by kind. No token is in two of the counts but `reasoning`, which `output` holds too. */
const TokensSchema = Schema.Struct({
  /** Read for the first time, so neither from a cache nor into one. */
  input: Count,
  output: Count,
  // Each of these is left out by a tool that does not tell of it, as that is not the same as 0.
  cacheRead: Schema.optionalKey(Count),
  cacheWrite: Schema.optionalKey(Count),
  reasoning: Schema.optionalKey(Count),
});
export type Tokens = typeof TokensSchema.Type;

type Told<Kinds extends keyof Tokens> = { readonly [Kind in Kinds]?: number | null | undefined };

/** The counts a tool told, without those it left out or sent as null. */
export const tokensOf = ({
  input,
  output,
  cacheRead,
  cacheWrite,
  reasoning,
}: Pick<Tokens, "input" | "output"> & Told<"cacheRead" | "cacheWrite" | "reasoning">): Tokens => ({
  input,
  output,
  ...(cacheRead == null ? {} : { cacheRead }),
  ...(cacheWrite == null ? {} : { cacheWrite }),
  ...(reasoning == null ? {} : { reasoning }),
});

/** What a turn used of one model. A part the tool said nothing of is left out. */
export const ModelUseSchema = Schema.Struct({
  model: Schema.optionalKey(Schema.String),
  tokens: Schema.optionalKey(TokensSchema),
  /** The tool's own reckoning at API prices. Only with `ownKey` is it what the person pays. */
  costUsd: Schema.optionalKey(Amount),
  /** Kiro's unit, which it counts in place of tokens. */
  credits: Schema.optionalKey(Amount),
  /** The person pays the model's maker by the token, on an API key of their own. */
  ownKey: Schema.optionalKey(Schema.Literal(true)),
});
export type ModelUse = typeof ModelUseSchema.Type;

/**
 * Hears what the turn used so far, by model. Each time is the whole turn, in place of the time
 * before, so a turn that is stopped keeps what the tool had told.
 */
export type HearsUsage = (used: readonly ModelUse[]) => void;

/** `one` and `two` together, or the one that is known. */
export function sum(one: number | undefined, two: number | undefined): number | undefined {
  if (one === undefined || two === undefined) return one ?? two;
  return one + two;
}

export const addTokens = (one: Tokens | undefined, two: Tokens): Tokens =>
  tokensOf({
    input: two.input + (one?.input ?? 0),
    output: two.output + (one?.output ?? 0),
    cacheRead: sum(one?.cacheRead, two.cacheRead),
    cacheWrite: sum(one?.cacheWrite, two.cacheWrite),
    reasoning: sum(one?.reasoning, two.reasoning),
  });
