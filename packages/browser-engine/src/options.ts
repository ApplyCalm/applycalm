// Which option of a page's own <select> an act names, or which number of a slider, found before the
// person is asked about it, so their card and the choice are of the same one (act.ts). A change here is the owner's to read line
// by line (AGENTS.md, rule 28).
import type { ElementHandle } from "playwright-core";
import {
  type Act,
  type ActRefusal,
  type Element as Control,
  listButton,
  optionRefused,
  slides,
} from "./guard/act.ts";
import { numberOn, type SliderNumbers } from "./slider.ts";

/** An option as a person sees it, with its value and its place, which tell two alike apart. */
export interface OptionAt {
  readonly label: string;
  readonly value: string;
  readonly place: number;
}

interface ListNode {
  readonly nodeName: string;
  readonly options?: ArrayLike<{
    readonly value: string;
    readonly label: string;
    readonly text: string;
  }>;
}

/** An option as the page holds it, with the text in it, which its label can leave out. */
interface Found extends OptionAt {
  readonly text: string;
}

/** The option of the <select> `element` whose value, or else whose label, is `named`. */
async function optionNamed(element: ElementHandle, named: string): Promise<Found | undefined> {
  const options = await element.evaluate((node: ListNode) =>
    Array.from(node.options ?? [], ({ value, label, text }, place) => ({
      label: label.trim(),
      value,
      place,
      text,
    })),
  );
  return (
    options.find(({ value }) => value === named) ??
    options.find(({ label }) => label === named.trim())
  );
}

/** Whether the agent may choose in the list the page draws for `control`. */
export const opensDrawnList = (control: Control): boolean =>
  control.tag.toLowerCase() !== "select" && (control.role === "combobox" || listButton(control));

// What an input that draws a list of its own says of it.
const OWN_LIST = "[role], [aria-controls], [aria-owns], [aria-haspopup], [aria-expanded]";

interface SuggestingNode {
  readonly nodeName: string;
  readonly list?: unknown;
  readonly matches?: (selector: string) => boolean;
}

/**
 * Whether `element` is an input for which only the browser suggests answers, by the <datalist> it
 * names. It takes any text, so no act chooses there. A read-only one takes none, so it is not one.
 */
async function onlySuggests(element: ElementHandle, control: Control): Promise<boolean> {
  if (control.tag.toLowerCase() !== "input" || !(await element.isEditable())) return false;
  return element.evaluate(
    (node: SuggestingNode, own) => Boolean(node.list) && node.matches?.(own) === false,
    OWN_LIST,
  );
}

/**
 * The option of a <select> that `act` chooses, if it chooses there, or the number it types onto a
 * slider, or why it can do neither. Any list the page draws but a guarded one is refused, so the tab
 * stays the agent's.
 */
export async function chosenIn(
  element: ElementHandle,
  control: Control,
  act: Act,
): Promise<
  | { readonly refused: ActRefusal | "no_such_option" | "only_suggests" }
  | ({ readonly refused: "not_on_slider" } & SliderNumbers)
  | { readonly option: OptionAt | undefined; readonly number?: string }
> {
  if (act.kind === "type" && slides(control)) {
    const typed = await numberOn(element, act.text);
    if ("refused" in typed) return typed;
    // The slider's own way of writing it is judged too, and the number the browser rounds it to.
    const refused = optionRefused([typed.number, String(Number(typed.number))]);
    return refused === undefined ? { option: undefined, ...typed } : { refused };
  }
  if (act.kind !== "select") return { option: undefined };
  if (opensDrawnList(control))
    return (await onlySuggests(element, control))
      ? { refused: "only_suggests" }
      : { option: undefined };
  if (control.tag.toLowerCase() !== "select") return { refused: "drawn_list" };
  const found = await optionNamed(element, act.option);
  if (found === undefined) return { refused: "no_such_option" };
  const { text, ...option } = found;
  const refused = optionRefused([option.value, option.label, text]);
  return refused === undefined ? { option } : { refused };
}
