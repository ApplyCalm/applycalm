import type { NeedsYou } from "@applycalm/core/phone-link/messages";

export type Need = NeedsYou["waiting"][number];
/** `otherSite` is a job board's site or a frame's, which is not called the employer's own. */
export type NeedLine = Need["kind"] | "otherSite" | "onComputer";

/** Whether the person already asked for the next turn, so what stopped the agent needs them no more. */
export const askedOn = (kind: Need["kind"] | null, inLine: true | undefined): boolean =>
  inLine === true && (kind === "failed" || kind === "agent");

/** What the row of an application says under its name, a line for each. */
export function needLines({ kind, otherSite, onComputer }: Need): readonly NeedLine[] {
  return [
    otherSite === true ? "otherSite" : kind,
    ...(onComputer === true ? (["onComputer"] as const) : []),
  ];
}
