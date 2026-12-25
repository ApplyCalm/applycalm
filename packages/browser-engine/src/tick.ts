// Turns a radio button or a box on or off by the browser's own click on the control itself, while
// what its page then sends is held (agent-press.ts). Nothing the page draws in, over or around its
// label is pressed. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { ElementHandle } from "playwright-core";
import { agentPressed, pressSettled } from "./agent-press.ts";
import { waitNodeSlice, type WaitState } from "./combobox-probe.ts";
import { answeredBeside } from "./held-step.ts";
import { formOf } from "./pressed-form.ts";
import { reachedFrom } from "./reach.ts";
import { personsNow, pressEnded, withNoDialog } from "./step.ts";

// How long the control may take to show the answer, as a page that draws it anew first does.
const KEEP_MS = 3000;
const POLL_MS = 50;
// A page may take the answer back, or send it, a moment after the click.
const HEARD_MS = 250;

const ACTED = { acted: true } as const;
const NOT_KEPT = { refused: "answer_not_kept" } as const;

/**
 * Clicks `node`, a radio button or a box, as the browser does for a person: of such an input that
 * click only changes whether it is on. Its label comes into view first, for the person who watches.
 * It reads each part from the browser, as a page can name a field "click".
 */
function clickChoice(node: unknown): boolean {
  const parts = [
    ["Element", "matches"],
    ["HTMLElement", "click"],
    ["HTMLInputElement", "labels"],
    ["Element", "scrollIntoView"],
  ];
  const [matches, click, labelsOf, show] = parts.map(([type = "", key = ""]): unknown => {
    const ctor: unknown = Reflect.get(globalThis, type);
    const proto: unknown = typeof ctor === "function" ? Reflect.get(ctor, "prototype") : null;
    const own =
      typeof proto === "object" && proto !== null
        ? Reflect.getOwnPropertyDescriptor(proto, key)
        : undefined;
    return own?.get ?? own?.value;
  });
  if (typeof matches !== "function" || typeof click !== "function") return false;
  const choice = "input:is([type=checkbox i], [type=radio i])";
  const off = ':disabled, [aria-disabled="true" i]';
  if (Reflect.apply(matches, node, [choice]) !== true) return false;
  if (Reflect.apply(matches, node, [off]) !== false) return false;
  const labels: unknown =
    typeof labelsOf === "function" ? Reflect.apply(labelsOf, node, []) : undefined;
  const label: unknown =
    typeof labels === "object" && labels !== null ? Reflect.get(labels, 0) : undefined;
  if (typeof show === "function")
    Reflect.apply(show, label ?? node, [{ block: "nearest", behavior: "instant" }]);
  Reflect.apply(click, node, []);
  return true;
}

/** Whether `input` shows `checked` once its page is quiet after the click, or the person took it. */
async function kept(input: ElementHandle, checked: boolean, state: WaitState): Promise<boolean> {
  // The click may take the page away, and the control with it.
  const shows = () => input.isChecked().catch(() => undefined);
  const deadline = Date.now() + KEEP_MS;
  for (;;) {
    const now = await shows();
    const over = Date.now() >= deadline || personsNow(state);
    if (now === undefined || over) return now === checked;
    if (now === checked && pressSettled(state.page, Date.now(), HEARD_MS)) return true;
    await waitNodeSlice(POLL_MS, state.ended);
  }
}

/**
 * Turns `input`, a radio button or a box, on or off as `checked` says, unless it is so already. It
 * counts only when the input itself then shows the answer. A radio button is never turned off.
 */
export async function tick(
  input: ElementHandle,
  checked: boolean,
  state: WaitState,
): Promise<typeof ACTED | typeof NOT_KEPT> {
  const { page } = state;
  if ((await input.isChecked()) === checked) return ACTED;
  if (!checked && (await input.getAttribute("type"))?.toLowerCase() === "radio") return NOT_KEPT;
  return withNoDialog(input, async () => {
    state.stillAtWork();
    // Reading the form runs in the page, which can send as it is read, so the hold starts before.
    agentPressed(page, Date.now(), { answers: true, form: null }, reachedFrom(page));
    const answered = await answeredBeside(page, input);
    const form = await formOf(input, false);
    state.stillAtWork();
    agentPressed(page, Date.now(), { answers: true, form, answered }, reachedFrom(page));
    if (!(await pressEnded(page, input.evaluate(clickChoice)))) return NOT_KEPT;
    return (await kept(input, checked, state)) ? ACTED : NOT_KEPT;
  });
}
