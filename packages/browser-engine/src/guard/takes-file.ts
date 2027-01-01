// Tells a control that takes a file of this computer, as "Dateien hochladen" says, in every language
// that has a table (languages/), by the words of takes-words.ts. English and Arabic are in files.ts,
// which alone reads this. An upload presses such a button, so each of its words must be one the lists
// know, as in the name of a step's button: one more word may say that it sends (ARCHITECTURE §4.4).
import { hasOnlyEnglish } from "./english.ts";
import { fold, type Folded } from "./fold.ts";
import { LANGUAGES } from "./languages/all.ts";
import type { LanguageWords } from "./languages/shape.ts";
import { finderOf, inTables, isWhole, madeOf, onlyOf } from "./phrases.ts";
import { TAKES_WORDS } from "./takes-words.ts";

// English words that stand beside any language's own, as in "Upload je CV" and "Pilih file".
const ANY_TAKES = "upload";
const ANY_FILES = "cv, resume, file, files, pdf, doc, docx, document, documents";

/** What finds in one language a control that takes a file, and one that says nothing else. */
function readerOf(words: LanguageWords) {
  const {
    takes = "",
    picks = "",
    around = "",
  } = TAKES_WORDS.find(({ language }) => language === words.language) ?? {};
  const listed = (...lists: readonly string[]) => inTables([words], () => lists.join(","));
  const alone = listed(takes, ANY_TAKES);
  const [saysTakes, saysPicks] = [finderOf(alone), finderOf(listed(picks))];
  const isWholeName = onlyOf(alone.filter(isWhole), listed(words.asking));
  const saysFile = finderOf(listed(words.files, ANY_FILES));
  // Any ending would let "photoID" and "documentAndSubmit" through, so the lists name each one.
  const known = `${takes},${words.files}`.replaceAll(/[=*]/g, "");
  const saysNoMore = madeOf(listed(known, ANY_TAKES, picks, ANY_FILES, words.asking, around));
  const asks = (text: Folded): boolean =>
    saysTakes(text) || isWholeName(text) || (saysPicks(text) && saysFile(text));
  return { asks, asksAlone: (text: Folded): boolean => asks(text) && saysNoMore(text) };
}

const READERS = LANGUAGES.map(readerOf);

/** Whether a control that says `words` asks for a file, in a language that has a table. */
export function asksForFile(words: string): boolean {
  if (hasOnlyEnglish(words)) return false;
  const folded = fold(words);
  return READERS.some(({ asks }) => asks(folded));
}

/** The same, where each of its words is one that language's lists know. */
export function onlyAsksForFile(words: string): boolean {
  if (hasOnlyEnglish(words)) return false;
  const folded = fold(words);
  return READERS.some(({ asksAlone }) => asksAlone(folded));
}
