// Where a field the agent acted on stands on the page, as the fill keeps it (core fill.ts): so two
// fields of one name, such as two schools or a Yes in two questions, count as two on the ready
// card (gap review of 2026-12-13, finding 16).
import { elementLinesOf, type Seen } from "@applycalm/browser-engine/elements";

/** A field by its name, the named groups around it, and how many fields of both came before it. */
export interface Place {
  readonly field: string;
  readonly groups?: readonly string[];
  readonly nth?: number;
}

// Not by role: the ready card tells fields apart by name and groups, so a list and a box both
// named School are two fields there.
const kindOf = (seen: Seen) => JSON.stringify([seen.name, seen.groups ?? []]);

/** The field `ref` names in read `tree`, or a field with no name when the read shows no such ref. */
export function placeOf(tree: string, ref: string): Place {
  const fields = elementLinesOf(tree).filter((line) => line.ref !== undefined);
  const at = fields.findIndex((line) => line.ref === ref);
  const seen = fields[at]?.seen;
  if (seen === undefined) return { field: "" };
  const kind = kindOf(seen);
  const nth = fields.slice(0, at).filter((line) => kindOf(line.seen) === kind).length;
  return {
    field: seen.name,
    ...(seen.groups === undefined ? {} : { groups: seen.groups }),
    ...(nth > 0 ? { nth } : {}),
  };
}
