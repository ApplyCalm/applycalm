import type { NeedsYou } from "@applycalm/core/phone-link/messages";

export type Need = NeedsYou["waiting"][number];
export type NeedLine = Need["kind"] | "inLine" | "onComputer";

/** Whether the person already asked for the next turn, so what stopped the agent needs them no more. */
export const askedOn = (kind: Need["kind"] | null, inLine: true | undefined): boolean =>
  inLine === true && (kind === "failed" || kind === "agent");

/** What the row of an application says under its name, a line for each. */
export function needLines({ kind, inLine, onComputer }: Need): readonly NeedLine[] {
  if (askedOn(kind, inLine)) return ["inLine"];
  return [
    kind,
    ...(inLine === true ? (["inLine"] as const) : []),
    ...(onComputer === true || kind === "ready" ? (["onComputer"] as const) : []),
  ];
}
