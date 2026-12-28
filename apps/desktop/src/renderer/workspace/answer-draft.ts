// The person's answer on a question card, the agent's draft at first, and whether to save it, kept
// per application and question in the page (kept.ts) until it is sent.
import { keptStore, useDraftKey, useKept } from "./kept.ts";

interface AnswerDraft {
  readonly text: string;
  readonly save: boolean;
}

/** Every answer begun on a question's own card, by its application and its number. */
export const answers = keptStore<AnswerDraft | undefined>(
  undefined,
  (answer) => answer === undefined,
);

/** The answer to question `number` as the person left it, which starts as the agent's `draft`. */
export function useAnswerDraft(number: number | undefined, draft: string) {
  const owner = useDraftKey();
  const [kept, change] = useKept(answers, `${owner}/${String(number)}`);
  return {
    text: kept?.text ?? draft,
    save: kept?.save ?? false,
    write: (text: string) => change((now) => ({ text, save: now?.save ?? false })),
    tick: (save: boolean) => change((now) => ({ text: now?.text ?? draft, save })),
    sent: () => change(() => undefined),
  };
}
