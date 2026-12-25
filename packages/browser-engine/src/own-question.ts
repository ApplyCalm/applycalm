// Whether a list with no name after a birth date shows its question as its first option, read on the
// live page (guard/first-option.ts; ARCHITECTURE §4.4). A change here is the owner's to read line by
// line (AGENTS.md, rule 28).
import { Schema } from "effect";
import type { ElementHandle } from "playwright-core";
import type { Seen } from "./elements.ts";
import { asName } from "./opens-list.ts";

const readTexts = Schema.decodeUnknownSync(Schema.Array(Schema.String));

/** What a frame shows of the element a ref names, which may be no list. */
interface ListNode {
  readonly nodeName: unknown;
  readonly options?: ArrayLike<{
    readonly value: string;
    readonly defaultSelected: boolean;
    readonly disabled: boolean;
    readonly label: string;
    readonly textContent: string | null;
  }>;
}

/**
 * The words of the first option of `element`, a <select>, where that option has no value or is the
 * one chosen as the page opens, and none otherwise.
 */
const firstOf = (element: ElementHandle) =>
  element.evaluate((node: ListNode) => {
    if (typeof node.nodeName !== "string" || node.nodeName.toUpperCase() !== "SELECT") return [];
    const options = Array.from(node.options ?? []);
    const [first] = options;
    if (first === undefined) return [];
    // HTML chooses the last option marked so, and with none the first one that is not greyed out.
    const opens =
      options.findLast((option) => option.defaultSelected) ??
      options.find((option) => !option.disabled);
    return first.value === "" || opens === first ? [first.label, first.textContent ?? ""] : [];
  });

/** `seen` named by the question of its first option, in place of the birth date before it. */
export async function byOwnQuestion(element: ElementHandle, seen: Seen): Promise<Seen> {
  const { own, beside: _before, ...rest } = seen;
  if (own === undefined) return seen;
  const texts = readTexts(await firstOf(element)).map(asName);
  return texts.includes(asName(own.option)) ? { ...rest, name: own.asks } : seen;
}
