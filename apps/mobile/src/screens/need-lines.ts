import type { NeedsYou } from "@applycalm/core/phone-link/messages";

export type Need = NeedsYou["waiting"][number];
/** `otherSite` is a job board's site or a frame's, which is not called the employer's own. */
export type NeedLine =
  | Need["kind"]
  | "otherSite"
  | "refill"
  | "emailMade"
  | "packMade"
  | "onComputer";

const MADE = { email: "emailMade", pack: "packMade" } as const;

/** Whether the person already asked for the next turn, so what stopped the agent needs them no more. */
export const askedOn = (kind: Need["kind"] | null, inLine: true | undefined): boolean =>
  inLine === true && (kind === "failed" || kind === "agent");

/** What the row of an application says under its name, a line for each. */
export function needLines(need: Need): readonly NeedLine[] {
  const { kind, otherSite, made, refill, onComputer } = need;
  const named = refill === true ? "refill" : otherSite === true ? "otherSite" : kind;
  return [
    made === undefined ? named : MADE[made],
    ...(onComputer === true ? (["onComputer"] as const) : []),
  ];
}
