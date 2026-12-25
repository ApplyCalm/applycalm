// What the person last looked at on the Usage page, kept on this device for the next visit.
import { Option, Schema } from "effect";
import { useState } from "react";
import { ShownAgentSchema } from "../../../shared/shown-agent.ts";
import { PERIODS } from "./figures.ts";

const KEY = "applycalm.usage";

const View = Schema.Struct({
  measure: Schema.Literals(["tokens", "cost", "limits"]),
  days: Schema.Literals(PERIODS),
  by: Schema.Literals(["model", "application", "account", "day"]),
  /** The providers the person left out of the sums. */
  without: Schema.Array(ShownAgentSchema.fields.provider),
});
export type UsageView = typeof View.Type;

const FIRST: UsageView = { measure: "tokens", days: 7, by: "model", without: [] };
const decode = Schema.decodeUnknownOption(Schema.fromJsonString(View));

/** The view kept as `raw`, or the first one where none is kept or an older app kept another. */
export const keptView = (raw: string | null): UsageView =>
  raw === null ? FIRST : Option.getOrElse(decode(raw), () => FIRST);

export function useUsageView() {
  const [view, setView] = useState(() => keptView(localStorage.getItem(KEY)));
  const change = (changes: Partial<UsageView>) => {
    const next = { ...view, ...changes };
    localStorage.setItem(KEY, JSON.stringify(next));
    setView(next);
  };
  return { view, change };
}
