// How sensitive.ts reads a name glued to other words: after a possessive, with Arabic's words
// joined to a short name, after a list's number and at a slash (Question 97, ARCHITECTURE §4.4).

// A possessive, as in "card's number" or "cards' numbers", names the thing it follows.
export const POSSESSIVE = /(?<=\p{L})'s?(?!\p{L})/gu;

/**
 * `plain` without Arabic's "and" or "so", "with", "as" or "for" before a word, and "his", "her",
 * "their", "our" or "your" after one, as "والرقم", "بالبنك", "للبنك" and "رقمه" read.
 */
export const lessClitics = (plain: string): string =>
  !/\p{sc=Arabic}/u.test(plain)
    ? plain
    : plain
        .replaceAll(/(?<![\p{L}\p{N}])[وف]?(?:[بك]?ال|لل)(?=\p{L}{2})/gu, "ال")
        .replaceAll(/(?<![\p{L}\p{N}])[وف]?[بكل]?(?!ال)(?=\p{L}{3})/gu, "")
        .replaceAll(
          /(?<![\p{L}\p{N}])(?!ال)(\p{L}{3,}?)(?:ه|ها|هم|هما|هن|نا|ك|كم|كما|كن)(?![\p{L}\p{N}])/gu,
          "$1",
        );

// A list's number before a name, as "1." or "2)", which a page may glue to it, as in "1.No.".
const LIST_NUMBER = /^\s*\p{Nd}+[.)]\s*/u;

// A name of more parts than this is read whole, as before Question 97, so a page cannot have the
// guard read each of thousands of parts with each of a group's forms.
const MOST_PARTS = 12;

/** `written` without a list's number before it, and each of its names a slash parts, as "No./Issue date" does. */
export function partsOf(written: string): string[] {
  const unlisted = written.replace(LIST_NUMBER, "");
  const parts = unlisted.split("/");
  const parted = parts.length > 1 && parts.length <= MOST_PARTS;
  return [...(unlisted === written ? [] : [unlisted]), ...(parted ? parts : [])];
}
