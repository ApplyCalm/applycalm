// Whether two forms ask the same question, so that one answer can go to both (DESIGN.md, Your turn).
// Only what is certain is joined, and plain code decides it: the same words, the same choices and the
// same language. The agent gives no choices for a field that takes several, so it counts as one for
// free text (docs/log/next.md, 1154).
import { OWN_WORDS } from "./own-question-words.ts";
import { isOwnChoice, isOwnQuestion, type JobNames, knowsLanguage } from "./own-question.ts";

export interface FormQuestion {
  readonly question: string;
  /** What the form offers, for a field that takes one of a list. */
  readonly options?: readonly string[] | undefined;
  /** Only Yes or No answers it, as its words name something private. */
  readonly yesNo?: boolean | undefined;
  /** False where the agent said that it is about this job alone. */
  readonly saveable?: boolean | undefined;
  /** The language of the application, or null while nobody knows it. */
  readonly language: string | null;
}

const NEEDED = Object.values(OWN_WORDS)
  .flatMap(({ needed }) => needed.split(", "))
  // The longest first, so "required field" goes whole.
  .toSorted((a, b) => b.length - a.length)
  .join("|");
// The form's note stands apart from the question: in brackets, or after a star, a mark or a line.
const NEEDED_LAST = new RegExp(`[(\\[{【*|:?؟.–—\\n-]\\s*(?:${NEEDED})[\\s)\\]}】*.!]*$`, "iu");
const NEEDED_FIRST = new RegExp(`^\\s*[(\\[{【*]\\s*(?:${NEEDED})\\s*[)\\]}】*:]`, "iu");
const ARABIC_MARKS = /[\u064B-\u0652\u0670\u0640]/gu;
// A sign that is part of a word's meaning stays, as in "C++", "C#" and "50%".
// So does one between two digits, as "1.5 years" is another than "1-5 years".
const SIGNS = /(?<=\p{N})([^\p{L}\p{M}\p{N}\s]+)(?=\p{N})|[^\p{L}\p{M}\p{N}\p{S}#%&@]+/gu;

// The forms of one letter or sign are the same, as of a wide or a small one, and of an Arabic letter
// from a PDF. Raised and lowered digits, fractions and Roman numerals stay, as 10² is no 102.
const foldForms = (text: string) =>
  text
    .replaceAll(/[^²³¹¼-¾\u2070-\u209F\u2150-\u218B]+/gu, (part) => part.normalize("NFKC"))
    .normalize("NFC");

/** `question` without the form's own word that it has to be answered. */
const withoutNote = (question: string): string =>
  foldForms(question)
    .replaceAll(/\p{Cf}/gu, "")
    .replace(NEEDED_LAST, " ")
    .replace(NEEDED_FIRST, " ")
    .trim();

/** The words of a form's question, without what one form writes otherwise than another. */
const wordsOf = (question: string): string =>
  question
    .replaceAll(ARABIC_MARKS, "")
    .replaceAll(SIGNS, (_, between: string | undefined) => between ?? " ")
    .trim()
    .toLowerCase();

/** A choice as it is compared. Its marks stay, as "<1 year" is another than "1 year". */
export const plainChoice = (option: string): string =>
  foldForms(option)
    .replaceAll(/\p{Cf}/gu, "")
    .replaceAll(/\s+/gu, " ")
    .trim()
    .toLowerCase();

/**
 * What every form that asks this question shares, or undefined for one that stands alone: about its
 * own job, about who the person is, about what only they fill in, or in a language whose words
 * ApplyCalm does not know. `jobs` are all whose forms ask something, as a question can name any.
 */
export function questionKey(asked: FormQuestion, jobs: JobNames): string | undefined {
  const { question, options = [], yesNo, saveable, language } = asked;
  if (yesNo === true || saveable === false) return undefined;
  if (language === null || !knowsLanguage(language)) return undefined;
  const asks = withoutNote(question);
  const words = wordsOf(asks);
  if (words === "" || isOwnQuestion(asks, jobs)) return undefined;
  // "Status?" says nothing of its subject, and "Citizen" under it does.
  if (options.some((option) => isOwnChoice(option, jobs))) return undefined;
  const choices = [...new Set(options.map(plainChoice))].toSorted();
  return JSON.stringify([new Intl.Locale(language).language, words, choices]);
}
