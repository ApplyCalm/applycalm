// The person's answers in a request of the agent's own, kept per application and request in the page
// (kept.ts) until they are sent.
import { useEffect, useRef } from "react";
import { keptStore, useDraftKey, useKept } from "./kept.ts";
import type { WaitingApproval } from "../../shared/approvals.ts";

const NONE: readonly string[] = [];
const drafts = keptStore(NONE, (answers) => answers.every((text) => text === ""));

/** The options that `answer` is made of, or none when the person wrote words of their own. */
export function pickedIn(answer: string, options: readonly string[]): readonly string[] {
  // The card joins picks in option order. Match whole endings so a comma in one label
  // cannot hide a longer choice or make a free answer look like a set of picks.
  const text = `${answer}, `;
  const endings = new Map<number, readonly string[]>([[text.length, NONE]]);
  for (const option of options.toReversed()) {
    const label = `${option}, `;
    // A single option can only be selected once.
    const later = [...endings];
    for (const [end, rest] of later) {
      const start = end - label.length;
      if (start < 0 || !text.startsWith(label, start)) continue;
      const found = endings.get(start)?.[0];
      if (found === undefined || found.length < option.length)
        endings.set(start, [option, ...rest]);
    }
  }
  return endings.get(0) ?? NONE;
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
