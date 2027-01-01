// The person's answers in a request of the agent's own, kept per application and request in the page
// (kept.ts) until they are sent.
import { useEffect, useRef } from "react";
import { keptStore, useDraftKey, useKept } from "./kept.ts";
import type { WaitingApproval } from "../../shared/approvals.ts";

const NONE: readonly string[] = [];
const drafts = keptStore(NONE, (answers) => answers.every((text) => text === ""));

/**
 * The options that `answer` is made of, in their order. None when the person wrote words of their
 * own, or when two sets of options make the same words, as one can have a comma in its name.
 */
export function pickedIn(answer: string, options: readonly string[]): readonly string[] {
  const text = `${answer}, `;
  /** What makes the text from a place to its end, of the options looked at so far. */
  const made = new Map<number, readonly string[] | "two ways">([[text.length, NONE]]);
  for (const option of options.toReversed()) {
    const label = `${option}, `;
    // An option is picked once, so what it makes here is no start for itself.
    const before = [...made];
    for (const [end, rest] of before) {
      const start = end - label.length;
      if (start < 0 || !text.startsWith(label, start)) continue;
      const more = made.has(start) || rest === "two ways" ? "two ways" : [option, ...rest];
      made.set(start, more);
    }
  }
  const picked = made.get(0) ?? NONE;
  return picked === "two ways" ? NONE : picked;
}

/**
 * The answers to the `many` questions of a request, by place, as the person left them. They go once
 * the card does with its answer `sent`. One that could not be sent turns the card on again.
 */
export function useApprovalDraft(
  { run, number }: Pick<WaitingApproval, "run" | "number">,
  many: number,
  sent: boolean,
) {
  const owner = useDraftKey();
  const [kept, change] = useKept(drafts, `${owner}/${run}:${number}`);
  const left = useRef(false);
  useEffect(() => {
    left.current = sent;
  }, [sent]);
  useEffect(
    () => () => {
      if (left.current) change(() => NONE);
    },
    [change],
  );
  // By place, as an id such as `constructor` would find what every object has.
  const answers = Array.from({ length: many }, (_, index) => kept[index] ?? "");
  const write = (index: number, text: string) =>
    change((now) => Array.from({ length: many }, (_, at) => (at === index ? text : now[at]) ?? ""));
  return { answers, write };
}
