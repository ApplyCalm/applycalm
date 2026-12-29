// Which acts change an answer by a key, and which first take steps of their own: they leave the field
// typed in last (held-step.ts) or go to a read-only box (open-box.ts). A change here is the owner's to
// read line by line (AGENTS.md, rule 28).
import type { WebContents } from "electron";
import type { ElementHandle } from "playwright-core";
import type { WaitState } from "./combobox-probe.ts";
import { type Act, type Element as Control, slides } from "./guard/act.ts";
import { leaveLast } from "./held-step.ts";
import { openBox, type Opened, readOnly } from "./open-box.ts";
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
 * Whether `act` on `control` first leaves the field typed in last, in a step of its own. Typing but
 * on a slider, other keys and a choice in a list the page draws do so themselves.
 */
export const leavesFirst = (act: Act, control: Control): boolean =>
  act.kind === "press"
    ? keyPicks(control, act.key)
    : act.kind === "type"
      ? slides(control)
      : !(act.kind === "select" && opensDrawnList(control));

/** An act, what the guard reads of its element, and which steps of its own it took already. */
interface Stepping {
  readonly act: Act;
  readonly control: Control;
  readonly left?: boolean;
  readonly opened?: boolean;
}

/** The step an act took, or why the act ends with it. */
type Stepped =
  | { readonly left: true }
  | { readonly opened: true }
  | { readonly refused: Exclude<Opened, "ready"> };

/**
 * Takes the next step before an act on `element`, which leaves the field typed in last or goes to a
 * read-only box, as that may open then. After a step the act starts again from its first check. Gives
 * nothing when no step is left. The page may send as a field is left, so the person's yes comes first.
 */
export async function stepsFirst(
  element: ElementHandle,
  { act, control, left, opened }: Stepping,
  working: Pick<WaitState, "ended" | "stillAtWork"> & { readonly page: WebContents },
): Promise<Stepped | undefined> {
  const text =
    act.kind === "type" && opened !== true && (await readOnly(element)) ? act.text : null;
  if (left !== true && (text !== null || leavesFirst(act, control))) {
    const last = await leaveLast(working, element, text !== null);
    // What the page then sent waits for the person, and so does the act.
    if (last === "stopped") return { refused: "answer_not_kept" };
    if (last === "goesOn") return { left: true };
  }
  if (text === null) return undefined;
  const came = await openBox(element, { text, list: opensDrawnList(control) }, working);
  return came === "ready" ? { opened: true } : { refused: came };
}
