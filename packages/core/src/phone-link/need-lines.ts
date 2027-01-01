// What an application that waits asks for, as a row of the phone app and the lock screen name it.
import type { NeedsYou } from "./messages.ts";

type Need = NeedsYou["waiting"][number];
/** `otherSite` is a job board's site or a frame's, which is not called the employer's own. */
export type NeedLine =
  | Need["kind"]
  | "otherSite"
  | "refill"
  | "siteAgain"
  | "emailMade"
  | "packMade"
  | "onComputer";

const GONE = { refill: "refill", site: "siteAgain" } as const;
const MADE = { email: "emailMade", pack: "packMade" } as const;

/** What the row of an application says under its name, a line for each. */
export function needLines(need: Need): readonly [NeedLine, ...NeedLine[]] {
  const { kind, otherSite, made, gone, onComputer } = need;
  const own = otherSite === true ? "otherSite" : kind;
  const named = gone === undefined ? own : GONE[gone];
  const first = made === undefined ? named : MADE[made];
  return onComputer === true ? [first, "onComputer"] : [first];
}
