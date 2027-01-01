// What stays over the lists: that they are old, that a press is on its way, or what became of it.
import type { ListShown } from "@applycalm/core/phone-side/application-list";
import type { LineShown } from "../jobs/line-presses.ts";

type Over = "lost" | "old" | "slow" | "told";

interface Now {
  /** The list is old, as the connection has been away for a while. */
  readonly closed: boolean;
  /** A press has waited a while for its answer. */
  readonly slow: boolean;
  readonly told: LineShown["told"];
}

/** A press the lost connection took with it tells of both, so one banner says so. */
export function overLists({ closed, slow, told }: Now): readonly Over[] {
  if (closed && told === "lost") return ["lost"];
  return [
    ...(closed ? (["old"] as const) : []),
    ...(slow ? (["slow"] as const) : []),
    ...(told === undefined ? [] : (["told"] as const)),
  ];
}

/** Why the applications or the CVs on show may be old: the connection has been away for a while, or the computer
 * did not give them anew. */
export function whyOld(
  closed: boolean,
  { rows, trouble }: Pick<ListShown, "trouble"> & { readonly rows: readonly unknown[] | undefined },
): "away" | "notGiven" | undefined {
  if (rows === undefined) return undefined;
  if (closed) return "away";
  return trouble === undefined ? undefined : "notGiven";
}
