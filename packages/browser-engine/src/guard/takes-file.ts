// Tells a control that takes a file of this computer, as "Dateien hochladen" says, in every language
// that has a table (languages/), by the words of takes-words.ts. English and Arabic are in files.ts,
// which alone reads this.
import { hasOnlyEnglish } from "./english.ts";
import { fold, type Folded, foldedWords } from "./fold.ts";
import { LANGUAGES } from "./languages/all.ts";
import { type LanguageWords, phrasesOf } from "./languages/shape.ts";
import { finderOf, inTables, isWhole, onlyOf } from "./phrases.ts";
import { TAKES_WORDS } from "./takes-words.ts";

// Words for a file that stand beside any language's own, as in "Pilih file" and "上传 CV".
const ANY_FILES = "cv, resume, file, files, pdf, document, documents";

const wordsFor = (language: string) => TAKES_WORDS.find((one) => one.language === language);

/** What finds in one language a control that takes a file, and says nothing that is the person's. */
function readerOf(words: LanguageWords) {
  const { takes = "", picks = "", own = "" } = wordsFor(words.language) ?? {};
  const listed = (...lists: readonly string[]) => inTables([words], () => lists.join(","));
  const alone = listed(takes);
  const [saysTakes, saysPicks] = [finderOf(alone), finderOf(listed(picks))];
  const isWholeName = onlyOf(alone.filter(isWhole), listed(words.asking));
  const saysFile = finderOf(listed(words.files, ANY_FILES));
  // A step's button never takes a file, so its rule counts these words among those it refuses.
  const itsOwn = phrasesOf(`${takes},${picks}`).map((text) => foldedWords(text.replace("=", "")));
  const isOwn = (text: string) =>
    itsOwn.some((one) => one.startsWith(foldedWords(text.replace("*", ""))));
  const others = phrasesOf(`${words.refuses},${words.next}`).filter((text) => !isOwn(text));
  const saysMore = finderOf(listed(others.join(","), own));
  return (text: Folded): boolean =>
    (saysTakes(text) || isWholeName(text) || (saysPicks(text) && saysFile(text))) &&
    !saysMore(text);
}

const READERS = LANGUAGES.map(readerOf);

/** Whether a control that says `words` asks for a file, in a language that has a table. */
export function asksForFile(words: string): boolean {
  if (hasOnlyEnglish(words)) return false;
  const folded = fold(words);
  return READERS.some((asksIn) => asksIn(folded));
}
