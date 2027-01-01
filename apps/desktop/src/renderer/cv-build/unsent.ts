// The answers the person began and did not send, each by its question, so a look at another question
// or another page of the app loses none. They are in the page's memory alone.
import type { BuildAsk } from "../../shared/cv-build.ts";

/** What names a question: the agent's own by its words, and the app's in any language of the app. */
export const askKey = ({ about, question = "" }: BuildAsk): string =>
  about === "gap" ? `gap ${question}` : about;

const kept = new Map<string, string>();

/** What the person wrote for `question` and did not send, if anything. */
export const unsentFor = (question: string): string | undefined => kept.get(question);

export function keepUnsent(question: string, text: string): void {
  kept.set(question, text);
}

/** `question` was answered or skipped. */
export function dropUnsent(question: string): void {
  kept.delete(question);
}

export function dropAllUnsent(): void {
  kept.clear();
}

/** The CV they were for is done, or the person started again. */
export function endBuild(): void {
  dropAllUnsent();
  window.applycalm.endCvBuild().catch((error: unknown) => window.reportError(error));
}
