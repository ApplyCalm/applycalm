// Whether a read of a page finds a field only the person fills, with a value in it or none. A box of
// such a page may say what they put there, so the agent hears none of its words (ARCHITECTURE §4.3).
// A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { Schema } from "effect";
import type { Page } from "playwright-core";
import { elementLinesOf } from "./elements.ts";
import { isPersonsField } from "./guard/odd.ts";

// The roles of a field. The options of a list go by the words of their list.
const FIELD_ROLES = new Set([
  "textbox",
  "searchbox",
  "spinbutton",
  "combobox",
  "listbox",
  "slider",
  "checkbox",
  "radio",
  "switch",
]);

const readKinds = Schema.decodeUnknownSync(
  Schema.Array(Schema.Struct({ type: Schema.String, autocomplete: Schema.String })),
);

interface FieldNode {
  readonly getAttribute: (name: string) => string | null;
}

/** The type and the autocomplete of every field of `tab`, also of one the page hides from a read. */
async function kindsOf(tab: Page) {
  const frames = await Promise.all(
    tab.frames().map((frame) =>
      frame
        .locator("input, select, textarea")
        .evaluateAll((nodes: FieldNode[]) =>
          nodes.map((node) => ({
            type: node.getAttribute("type") ?? "",
            autocomplete: node.getAttribute("autocomplete") ?? "",
          })),
        )
        .then(readKinds),
    ),
  );
  return frames.flat();
}

/** Whether `tab`, whose read gave `tree`, asks for anything only the person fills. */
export async function asksPerson(tab: Page, tree: string): Promise<boolean> {
  const fields = elementLinesOf(tree).filter(({ seen }) => FIELD_ROLES.has(seen.role));
  if (fields.some(({ seen }) => isPersonsField(seen))) return true;
  return (await kindsOf(tab)).some((kind) => isPersonsField({ name: "", ...kind }));
}
