// What a field's name is a part of an ID as, for the search for the heading over its group (heads.ts;
// ARCHITECTURE §4.4). A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { askedOfId, isBareDate, isBareNumber, isPartOfId } from "./guard/id-parts.ts";
import { nameAsOn } from "./guard/name-as-on.ts";
import type { PartKind } from "./heads.ts";

/** What `name` is a part of an ID as. */
function partKindOf(name: string): PartKind {
  // A heading that names an ID over a name "as on the ID" keeps the name the person's too.
  if (nameAsOn(name) !== undefined) return "number";
  // What stands in brackets may say which date or number it is, as "Date (of issue)" does.
  const open = name.replaceAll(/[()[\]（）［］]/g, " ");
  if (open !== name && !isBareDate(open) && !isBareNumber(open) && isPartOfId(open)) return "part";
  if (isBareDate(name)) return "bare";
  if (isBareNumber(name)) return "number";
  return isPartOfId(name) ? "part" : (askedOfId(name) ?? "none");
}

/** Tells what each name is a part of an ID as, once for each. */
export function partReader(): (name: string) => PartKind {
  const known = new Map<string, PartKind>();
  return (name) => {
    const kind = known.get(name) ?? partKindOf(name);
    known.set(name, kind);
    return kind;
  };
}
