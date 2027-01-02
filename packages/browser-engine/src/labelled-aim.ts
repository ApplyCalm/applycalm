// Finds which of the words beside a radio button or a box with no label a person presses for it
// (labelled-beside.ts). Each function runs in the page, so it calls nothing outside.
import type { Purse } from "./labelled-beside.ts";
import type { Boxes } from "./labelled-look.ts";
import type { Tools } from "./labelled-page.ts";

/** How far down the window something starts, and how high it is. */
interface Place {
  readonly y: number;
  readonly height: number;
}

/** Where the words of a page stand, and the choices it hides. */
export interface Lines {
  readonly placeOf: (node: unknown) => Place;
  /** How much of its height `node` shares with `place`, which is below zero with a gap between. */
  readonly meet: (node: unknown, place: Place) => number;
  /** The place of `input`, or of what it stands on one line with, when what is around it tells. */
  readonly lineOf: (input: unknown) => Place | undefined;
}

export function linesOnPage({ tools, boxes }: { tools: Tools; boxes: Boxes }): Lines {
  const { kit, look, words } = tools;
  const { call } = kit;
  const isText = (node: unknown): boolean => call("Node", "nodeType", node) === 3;
  const placeOf = (node: unknown): Place => {
    if (!isText(node)) return boxes.boxOf(node);
    const range = call("Document", "createRange", call("Node", "ownerDocument", node));
    call("Range", "selectNodeContents", range, node);
    const box = call("Range", "getBoundingClientRect", range);
    const [y = 0, height = 0] = ["y", "height"].map((name) =>
      typeof box === "object" && box !== null ? Number(Reflect.get(box, name)) : 0,
    );
    return { y, height };
  };
  const meet = (node: unknown, { y, height }: Place): number => {
    const own = placeOf(node);
    return Math.min(own.y + own.height, y + height) - Math.max(own.y, y);
  };
  // The nearest thing a person sees before or after `node` in what holds it.
  const beside = (node: unknown, way: "previousSibling" | "nextSibling"): unknown[] => {
    for (
      let at = call("Node", way, node) ?? null;
      at !== null;
      at = call("Node", way, at) ?? null
    ) {
      const element = call("Node", "nodeType", at) === 1;
      if (element ? look.laid(at) : isText(at) && words(at) !== "") return [at];
    }
    return [];
  };
  const inline = (node: unknown): boolean =>
    isText(node) || look.style(node, "display").startsWith("inline");
  const lineOf = (input: unknown): Place | undefined => {
    if (look.laid(input)) return placeOf(input);
    for (const each of look.around(input)) {
      const near = [...beside(each, "previousSibling"), ...beside(each, "nextSibling")];
      if (near.length === 0) continue;
      const level = near.length < 2 || meet(near[0], placeOf(near[1])) > 0;
      // A hidden box goes on with the line of what is beside it, unless that is a block of its own.
      const on = level ? near : near.filter(inline);
      const found = on.find((node) => words(node) === "") ?? on[0];
      return found === undefined ? undefined : placeOf(found);
    }
    return undefined;
  };
  return { placeOf, meet, lineOf };
}

/** Finds the words a person presses for a choice. */
export interface Aim {
  /** The one of `nodes` that shows the words for `input`, or none when that is not clear. */
  readonly choose: (nodes: readonly unknown[], input: unknown) => unknown;
  /**
   * The element that shows the words for `input` in `block`, as far as they are clear. Each step
   * reads the words of an element once more, which `purse` pays for.
   */
  readonly within: (block: unknown, input: unknown, purse: Purse) => unknown;
  /** Whether a press can go to `node`: no text, no label, and nothing that takes no room itself. */
  readonly takes: (node: unknown) => boolean;
}

/**
 * Tells the words of a choice from what stands beside them: a star, a note in brackets, a message
 * the page marks as one, or words on another line than the choice, as an error under it is. Where
 * more words stand on its line, nothing tells which of them the page listens on.
 */
export function aimOnPage({ tools, lines }: { tools: Tools; lines: Lines }): Aim {
  const { kit, look, words, asked } = tools;
  const { placeOf, meet, lineOf } = lines;
  const { call, listOf, idRefs } = kit;
  const isElement = (node: unknown): boolean => call("Node", "nodeType", node) === 1;
  const bare = (node: unknown): boolean =>
    isElement(node) && look.style(node, "display") === "contents";
  const says = (node: unknown, past: RegExp): boolean =>
    /[\p{L}\p{N}]/u.test(words(node).replaceAll(past, ""));
  // What takes no room of its own has no place, so nothing tells its line.
  const apart = (one: unknown, other: unknown): boolean =>
    !bare(one) && !bare(other) && meet(one, placeOf(other)) <= 1;
  const choose: Aim["choose"] = (nodes, input) => {
    const all = nodes.filter((node) => says(node, /\s/g));
    const plain = all.filter((node) => says(node, /[([（【][^)\]）】]*[)\]）】]/g));
    // An option may be wholly in brackets, as "(None)" is.
    const saying = plain.length === 0 ? all : plain;
    if (saying.length < 2) return saying[0];
    const told = ["aria-describedby", "aria-errormessage"].flatMap((name) => idRefs(input, name));
    const own = saying.filter(
      (node) => !isElement(node) || !(look.is(node, asked.message) || told.includes(node)),
    );
    if (own.length < 2) return own[0];
    const line = lineOf(input);
    // A line counts once half of it, or of the choice's own, is level. Of several the first one does.
    const level = own.find(
      (node) =>
        line !== undefined && meet(node, line) * 2 > Math.min(placeOf(node).height, line.height),
    );
    const after = own.filter(
      (node) => (Number(call("Node", "compareDocumentPosition", input, node)) & 4) === 4,
    );
    const oneSide = after.length === 0 || after.length === own.length;
    const near = level ?? (oneSide ? own[0] : undefined);
    return own.every((node) => node === near || apart(node, near)) ? near : undefined;
  };
  // A part that takes no room of its own shows its words in the place of what holds it. No label is
  // pressed (click.ts), so for one with no field the press goes up from what holds it.
  const takes = (node: unknown): boolean =>
    isElement(node) && !look.is(node, "label") && !bare(node);
  const within: Aim["within"] = (block, input, { spend }) => {
    let [at, said] = [block, words(block)];
    while (spend(said.length)) {
      const nodes = listOf(call("Node", "childNodes", at));
      const whole = nodes.find((each) => isElement(each) && words(each) === said);
      const next = whole ?? choose(nodes, input);
      if (!takes(next)) return at;
      // No link beside other words is pressed for them, and nothing that takes no press.
      if (whole === undefined && (look.is(next, asked.leads) || !look.takesPress(next))) return at;
      [at, said] = [next, words(next)];
    }
    return at;
  };
  return { choose, within, takes };
}
