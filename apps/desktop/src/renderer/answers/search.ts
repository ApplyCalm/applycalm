// The search of Saved answers, as T3 Code's sidebar searches its threads (`normalizeSearchText`
// and `pullRequestMatchesSearchQuery` in apps/web): each word typed must be in the question or the
// answer. Claude chose it while the owner was away (PROGRESS, Questions 17).

/** Text as the search compares it: without marks such as Arabic vowels, in lower case. */
export function plainText(text: string): string {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** The answers that hold every word of `query`, in their order. An empty search keeps them all. */
export function searchAnswers<A extends { readonly question: string; readonly answer: string }>(
  answers: readonly A[],
  query: string,
): readonly A[] {
  const words = plainText(query)
    .split(" ")
    .filter((word) => word !== "");
  if (words.length === 0) return answers;
  return answers.filter((each) => {
    const text = plainText(`${each.question} ${each.answer}`);
    return words.every((word) => text.includes(word));
  });
}
