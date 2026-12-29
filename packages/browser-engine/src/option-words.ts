// The words of the options in a list a page draws: those a person sees, for the agent's answer, and
// all that one holds, for the guard and to know the option by. It runs inside Chromium, for
// combobox-lists.ts. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { Kit } from "./written.ts";

/** Whether an element is laid out, and whether its own text is seen there. */
export interface Look {
  readonly laid: boolean;
  readonly seen: boolean;
}

/** The name the agent knows an option by, which may be empty, and every word it holds. */
export interface OptionName {
  readonly name: string;
  readonly whole: string;
}

export interface OptionWords {
  /** Every word an element holds, also one the page hides, as the guard reads them. */
  readonly words: (element: unknown) => string;
  /** What the page calls an option in its `aria-label`. */
  readonly label: (option: unknown) => string;
  /**
   * The names of `options`: the words a person sees of each, or every word it holds where it shows
   * none or may be taken for another. A tip that opens on one later, or a tick, changes no name.
   */
  readonly names: (options: readonly unknown[]) => OptionName[];
  /** The name of one option, or its label when it holds no words. */
  readonly says: (option: unknown) => string;
}

/** What of the page an option's words are read with. */
interface Page {
  readonly kit: Kit;
  readonly attribute: (element: unknown, name: string) => string;
  readonly inside: (node: unknown) => unknown[];
  readonly look: (element: unknown) => Look;
}

export function optionWordsOnPage(
  _: unknown,
  { kit: { call }, attribute, inside, look }: Page,
): OptionWords {
  // A part may be seen inside one that is hidden, as each has its own visibility, but not inside one
  // that is not laid out. `seen` is left out where only all the words are asked for.
  const read = (node: unknown, asks: "all" | "seen" | "none"): { all: string; seen: string } => {
    const name = String(call("Node", "nodeName", node)).toUpperCase();
    if (["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT"].includes(name)) return { all: "", seen: "" };
    const { laid, seen } = asks === "seen" ? look(node) : { laid: false, seen: false };
    const each = inside(node).map((child) => {
      const kind = call("Node", "nodeType", child);
      if (kind === 1) return read(child, asks === "seen" && !laid ? "none" : asks);
      const text = kind === 3 ? String(call("Node", "nodeValue", child)) : "";
      return { all: text, seen: laid && seen ? text : "" };
    });
    return {
      all: each.map((one) => one.all).join(""),
      seen: each.map((one) => one.seen).join(""),
    };
  };
  const wordsIn = (element: unknown, asks: "all" | "seen") => {
    const { all, seen } = read(element, asks);
    return { all: all.replace(/\s+/g, " ").trim(), seen: seen.replace(/\s+/g, " ").trim() };
  };
  const words = (element: unknown) => wordsIn(element, "all").all;
  const label = (option: unknown) => attribute(option, "aria-label").replace(/\s+/g, " ").trim();
  // The fewest words ever seen of an option, by all it holds, as its page may draw it anew.
  const seenOf = new Map<string, string>();
  const named = new Map<string, string>();
  // Two that show the same may differ in a word the page hides, as "+1" of two countries. The other
  // one's tip may stand open, so all it holds is looked at.
  const nameOf = (whole: string): string => {
    const seen = seenOf.get(whole) ?? whole;
    if (!/[\p{L}\p{N}]/u.test(whole.replaceAll(seen, ""))) return seen;
    const alike = (other: string) => other !== whole && ` ${other} `.includes(` ${seen} `);
    return [...seenOf.keys()].some(alike) ? whole : seen;
  };
  const names = (options: readonly unknown[]): OptionName[] => {
    const wholes = options.map((option) => {
      const { all, seen } = wordsIn(option, "seen");
      const least = seenOf.get(all);
      if (all !== "" && (least === undefined || (seen !== "" && seen.length < least.length))) {
        seenOf.set(all, seen || all);
        named.clear();
      }
      return all;
    });
    for (const whole of wholes) if (!named.has(whole)) named.set(whole, nameOf(whole));
    return wholes.map((whole) => ({ name: named.get(whole) ?? whole, whole }));
  };
  const says = (option: unknown) => names([option])[0]?.name || label(option);
  return { words, label, names, says };
}
