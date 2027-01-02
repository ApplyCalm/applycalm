// Whether the words a list shows are an answer picked in it, or only ask for one. A read hides an
// answer only the person gives (list-captions.ts, values.ts). A change here is the owner's to read
// line by line (AGENTS.md, rule 28).
import { asksToChoose, isAnyPart } from "./answer-words.ts";
import type { Seen } from "./elements.ts";
import { tellsHow } from "./said-before.ts";
import { isBirthDate } from "./guard/birth-date.ts";
import { asksForOne, isPartOfId } from "./guard/id-parts.ts";
import { isPersonsField } from "./guard/odd.ts";
import { UNSPACED } from "./guard/private-words.ts";

/** Whether `words` ask for one answer of the person's, as "Month of birth" does, and hold no more. */
function onlyAsks(words: string): boolean {
  // A colon with no space may part a question from its answer.
  const each = words.split(/[\s:：]+/u).filter((word) => word !== "");
  const less = [each.slice(1), each.slice(0, -1)].map((some) => some.join(" "));
  return asksForOne(words) && !less.some((some) => some !== "" && asksForOne(some));
}

export const WORDS = /[\p{L}\p{N}]/u;
// A digit in a question is an answer, as in "Number 5".
export const DIGIT = /\p{N}/u;
// One word as short as this, or a last one of a few capitals, may be a series or a code a list
// offers, as "AN" is, though it names a part of an ID in some language.
const CODE = /^[\p{Lu}\p{Ll}]{1,2}$|(?:^| )\p{Lu}{1,4}$/u;
const namesPart = (words: string): boolean => isPartOfId(words) && !CODE.test(words);
export const isAsked = (words: string): boolean =>
  !DIGIT.test(words) && (namesPart(words) || onlyAsks(words));
/** Whether `words` a list shows are no answer: how to choose one, or only what is asked. */
export const isUnpicked = (words: string): boolean => tellsHow(words) || isAsked(words);

// A part of a date as a list shows it before a choice, as "MM" and "YYYY". "AA" may be a series.
const FORMAT = /^(?!AA$)(\p{L})\1{1,3}$/iu;
// A question and what follows its colon.
const SAID = /^([^:：]+)[:：]\s*(\S.*)$/u;

/** Whether `words` say what to choose or show a date's empty part. */
export const isPrompt = (words: string): boolean =>
  asksToChoose(words) || (FORMAT.test(words) && isAnyPart(words));

/**
 * Whether `words` hold what a list asks and then an answer, as "Month of birth: May" does, and not
 * how to choose one. Nothing where they are not both.
 */
function asksAndAnswers(words: string, seen: Seen): boolean | undefined {
  const [, asked = "", said = ""] = SAID.exec(words) ?? [];
  const asks = isAsked(asked.trim()) || asksForOne(asked.trim());
  if (asks && WORDS.test(said)) return !tellsHow(said) && !isPrompt(said);
  // A script without spaces may write the two as one.
  const own = words.replace(/[^\p{L}\p{N}]+$/u, "");
  const isBoth = UNSPACED.test(own) && isAskedApart(seen) && asksForOne(own.slice(0, -1));
  return isBoth || undefined;
}

/** Whether something else than its own name says that the field of `seen` is the person's. */
export const isAskedApart = (seen: Seen): boolean => isPersonsField({ ...seen, name: "" });

/**
 * Whether `words`, the name of the list `seen` or of a part inside it, may be the answer picked in
 * it: words that say neither how to choose nor what it asks. Where nothing else asks for something
 * of the person's, words that do are the question. A sign alone, as "×", is none.
 */
export function isAnswerIn(words: string, seen: Seen): boolean {
  if (!WORDS.test(words) || tellsHow(words)) return false;
  if (DIGIT.test(words)) return true;
  if (isPrompt(words)) return false;
  const answered = asksAndAnswers(words, seen);
  if (answered !== undefined) return answered;
  // "Savings account" asks for one as "Bank account" does, and is an answer under such a question.
  const { role, beside = "" } = seen;
  if (isAsked(words))
    return !namesPart(words) && !isBirthDate(words) && isPersonsField({ role, name: "", beside });
  return isAskedApart(seen) || !isPersonsField({ role: seen.role, name: words });
}
