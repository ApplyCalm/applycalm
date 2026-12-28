// An answer the person began and did not send, so a look at another page of the app loses none of
// it. It is in the page's memory alone.
let kept: { readonly question: string; readonly text: string } | undefined;

/** What the person wrote for `question` and did not send, if anything. */
export const unsentFor = (question: string): string | undefined =>
  kept?.question === question ? kept.text : undefined;

export function keepUnsent(question: string, text: string): void {
  kept = { question, text };
}

/** Its question was answered or skipped. */
export function dropUnsent(): void {
  kept = undefined;
}
