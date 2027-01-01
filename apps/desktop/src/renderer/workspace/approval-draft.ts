// The person's answers in a request of the agent's own, kept per application and request in the page
// (kept.ts) until they are sent.
import { useEffect, useRef } from "react";
import { keptStore, useDraftKey, useKept } from "./kept.ts";
import type { WaitingApproval } from "../../shared/approvals.ts";

const NONE: readonly string[] = [];
const drafts = keptStore(NONE, (answers) => answers.every((text) => text === ""));

interface Made {
  readonly picks: readonly string[];
  /** Whether another set of options makes the same words, as one can have a comma in its name. */
  readonly twice: boolean;
}

/**
 * The options that `answer` is made of, in their order, or none when the person wrote words of their
 * own. Where two sets of options make it, the card shows its words, if it `takesWords`.
 */
export function pickedIn(
  answer: string,
  options: readonly string[],
  takesWords = true,
): readonly string[] {
  const text = `${answer}, `;
  /** What makes the text from a place to its end, of the options looked at so far. */
  const made = new Map<number, Made>([[text.length, { picks: NONE, twice: false }]]);
  for (const option of options.toReversed()) {
    const label = `${option}, `;
    // An option is picked once, so what it makes here is no start for itself.
    const before = [...made];
    for (const [end, { picks, twice }] of before) {
      const start = end - label.length;
      if (start < 0 || !text.startsWith(label, start)) continue;
      made.set(start, { picks: [option, ...picks], twice: twice || made.has(start) });
    }
  }
  const whole = made.get(0);
  return whole === undefined || (whole.twice && takesWords) ? NONE : whole.picks;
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
