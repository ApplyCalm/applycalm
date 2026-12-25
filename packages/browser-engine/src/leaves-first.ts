// Which acts change an answer by a key, and which first leave the field typed in last, in a step of its
// own (held-step.ts). A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { Act, Element as Control } from "./guard/act.ts";
import { opensDrawnList } from "./options.ts";

// Inputs whose answer an arrow key changes, as it goes to the next choice, number or day.
const STEPPED = new Set("radio number date time datetime-local month week".split(" "));
// Fields that Home and End set to their least and most too.
const MEASURED = new Set(["slider", "spinbutton"]);

/**
 * Whether `key` can choose in `control` while its list asks its site for nothing: any key in a
 * <select>, on a slider or a number, an arrow key on a choice or a date, and Tab in a combobox, as many
 * lists pick the option their keys stand on.
 */
export const keyPicks = ({ role, tag, type }: Control, key: string): boolean =>
  tag.toLowerCase() === "select" ||
  type?.toLowerCase() === "range" ||
  MEASURED.has(role) ||
  (STEPPED.has(type?.toLowerCase() ?? "") && key.startsWith("Arrow")) ||
  (role === "combobox" && key === "Tab");

/**
 * Whether `act` on `control` first leaves the field typed in last, in a step of its own. Typing, other
 * keys and a choice in a list the page draws do so themselves.
 */
export const leavesFirst = (act: Act, control: Control): boolean =>
  act.kind === "press"
    ? keyPicks(control, act.key)
    : act.kind !== "type" && !(act.kind === "select" && opensDrawnList(control));
