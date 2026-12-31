import type { NeedsYou } from "@applycalm/core/phone-link/messages";

export type Need = NeedsYou["waiting"][number];

/** Whether the person already asked for the next turn, so what stopped the agent needs them no more. */
export const askedOn = (kind: Need["kind"] | null, inLine: true | undefined): boolean =>
  inLine === true && (kind === "failed" || kind === "agent");
