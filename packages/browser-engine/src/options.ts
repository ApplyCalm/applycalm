// Which option of a page's own <select> an act names, found before the person is asked about it, so
// their card and the choice are of the same one (act.ts). A change here is the owner's to read line
// by line (AGENTS.md, rule 28).
import type { ElementHandle } from "playwright-core";
import type { Offered } from "./combobox-probe.ts";
import {
  type Act,
  type ActRefusal,
  type Element as Control,
  listButton,
  optionRefused,
} from "./guard/act.ts";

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

// As many suggestions as a refusal names, and how long each may be.
const MOST = 50;
const LONGEST = 300;

interface SuggestedNode extends ListNode {
  readonly list?: ListNode | null;
  readonly getAttribute?: (name: string) => string | null;
}

/**
 * What the browser itself suggests in `element`, an input that names a <datalist>, or nothing for
 * any other. Such an input takes any text, so no act chooses there. One with a role of its own
 * draws its own list.
 */
async function suggestedIn(element: ElementHandle): Promise<Offered | undefined> {
  const said = await element.evaluate((node: SuggestedNode) =>
    node.nodeName !== "INPUT" || !node.list || node.getAttribute?.("role") !== null
      ? null
      : Array.from(node.list.options ?? [], ({ value }) => value),
  );
  if (said === null) return undefined;
  const safe = said.filter(
    (one) => one.trim() !== "" && one.length <= LONGEST && optionRefused([one]) === undefined,
  );
  return { options: safe.slice(0, MOST), more: safe.length > MOST };
}

/**
 * The option of a <select> that `act` chooses, if it chooses there, or why it can choose none. Any
 * list the page draws but a guarded one is refused, so the tab stays the agent's.
 */
export async function chosenIn(
  element: ElementHandle,
  control: Control,
  act: Act,
): Promise<
  | { readonly refused: ActRefusal | "no_such_option" }
  | ({ readonly refused: "only_suggests" } & Offered)
  | { readonly option: OptionAt | undefined }
> {
  if (act.kind !== "select") return { option: undefined };
  if (opensDrawnList(control)) {
    const suggested = await suggestedIn(element);
    return suggested ? { refused: "only_suggests", ...suggested } : { option: undefined };
  }
  if (control.tag.toLowerCase() !== "select") return { refused: "drawn_list" };
  const found = await optionNamed(element, act.option);
  if (found === undefined) return { refused: "no_such_option" };
  const { text, ...option } = found;
  const refused = optionRefused([option.value, option.label, text]);
  return refused === undefined ? { option } : { refused };
}
