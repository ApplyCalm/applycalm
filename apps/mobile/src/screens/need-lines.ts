import type { NeedsYou } from "@applycalm/core/phone-link/messages";

export type Need = NeedsYou["waiting"][number];
export type NeedLine = Need["kind"] | "inLine" | "onComputer";

/** What the row of an application says under its name, a line for each. */
export function needLines({ kind, inLine, onComputer }: Need): readonly NeedLine[] {
  // The person already asked for the next turn, so what stopped the agent needs them no more.
  if (inLine === true && (kind === "failed" || kind === "agent")) return ["inLine"];
  return [
    kind,
    ...(inLine === true ? (["inLine"] as const) : []),
    ...(onComputer === true ? (["onComputer"] as const) : []),
  ];
}
