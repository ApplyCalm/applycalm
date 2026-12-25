// What Pi says each message of a turn used. Pi runs on the person's own API key.
import { Option, Schema } from "effect";
import {
  addTokens,
  Amount,
  Counted,
  type HearsUsage,
  MaybeCounted,
  type Tokens,
} from "../token-usage.ts";

const messages = Schema.decodeUnknownOption(
  Schema.Struct({
    model: Schema.String,
    responseModel: Schema.optionalKey(Schema.NullOr(Schema.String)),
    usage: Schema.Struct({
      input: Counted,
      output: Counted,
      cacheRead: Counted,
      cacheWrite: Counted,
      reasoning: MaybeCounted,
      cost: Schema.optionalKey(Schema.Struct({ total: Amount })),
    }),
  }),
);

interface Used {
  readonly tokens: Tokens;
  /** Nothing once a message came without a price, as the rest is no longer the whole cost. */
  readonly costUsd: number | undefined;
}

/** Counts the assistant's messages of one turn. */
export function piUsage(hears: HearsUsage | undefined) {
  const models = new Map<string, Used>();
  return (message: unknown) => {
    const read = Option.getOrUndefined(messages(message));
    if (read === undefined) return;
    const { input, output, cacheRead, cacheWrite, reasoning, cost } = read.usage;
    const tokens = { input, output, cacheRead, cacheWrite };
    const count = input + output + cacheRead + cacheWrite;
    if (count === 0) return;
    const model = read.responseModel ?? read.model;
    const before = models.get(model);
    // Pi says 0 for a model it has no price of.
    const known = cost && cost.total > 0 && !(before && before.costUsd === undefined);
    models.set(model, {
      tokens: addTokens(before?.tokens, { ...tokens, ...(reasoning == null ? {} : { reasoning }) }),
      costUsd: known ? cost.total + (before?.costUsd ?? 0) : undefined,
    });
    hears?.(
      [...models].map(([name, used]) => ({
        model: name,
        ownKey: true,
        tokens: used.tokens,
        ...(used.costUsd === undefined ? {} : { costUsd: used.costUsd }),
      })),
    );
  };
}
