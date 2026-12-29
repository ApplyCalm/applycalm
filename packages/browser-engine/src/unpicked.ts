// Whether the words a list shows are an answer picked in it, or only ask for one. A read hides an
// answer only the person gives (list-captions.ts, values.ts). A change here is the owner's to read
// line by line (AGENTS.md, rule 28).
import { tellsHow } from "./elements.ts";
import { asksForOne, isPartOfId } from "./guard/id-parts.ts";

/** Whether `words` ask for one answer of the person's, as "Month of birth" does, and hold no more. */
function onlyAsks(words: string): boolean {
  const each = words.split(" ");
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

/** Whether `words` a list shows may be an answer. A sign alone, as "×", is none. */
export const isAnswer = (words: string): boolean => WORDS.test(words) && !isUnpicked(words);
