// Which entries and saved answers hold a fact only the person may give, such as an ID or a
// password. No message box offers those entries, and no agent is given either with a mention
// (docs/T3_FEATURES.md §3). A change here is the owner's to read line by line.
import type { StoredEntry } from "@applycalm/core/profile";
import { savedForAgent } from "@applycalm/harness-bridge/tools/person-reader";

// The reader is made for a form's questions, so it also refuses a line about work at a bank or on
// passwords. Such a line counts here only when it could hold a value, as the shapes below say.
const SIGN_OR_NUMBER = /[:=]|(?:\p{Nd}\P{Nd}*){4}/u;
// "lavender!7", "hunter2" and "7lavender", and neither "CI/CD" nor "OAuth2".
const CODE =
  /[\p{L}\p{N}][!?@$%^*_~|<>{}\\]+[\p{L}\p{N}]|(?<![\p{L}\p{N}])(?:\p{Ll}{3,}\p{Nd}|\p{Nd}+\p{Ll}{3,})/u;
const OWN = /\bmy\b/iu;
export const SECRET =
  "password|passcode|passphrase|passwort|contraseña|senha|mot de passe|كلمة المرور|كلمة السر|الرقم السري";
// A password can be a plain word, so a short line with one of these names counts as it stands.
const NAMES_SECRET = new RegExp(`(?:${SECRET})(?![\\p{L}\\p{N}])`, "iu");
// "Home password" names one, and "Password manager" names a tool.
const IS_SECRET = new RegExp(`(?:${SECRET})$`, "iu");
// "Implemented password resets" and "Reset the password" say what was done, and give none away.
const WORK_AFTER =
  "resets?|resetting|recovery|rotation|polic(?:y|ies)|rules?|managers?|management|security|hashing|encryption|authentication|auditing|audits?|cracking|hygiene|vaults?|storage|flows?|forms?|pages?|emails?|tools?|automation|integration|compliance|administration|support|software|testing|training";
const WORK_BEFORE =
  "resets?|resetting|forgotten|إعادة تعيين|استعادة|تغيير|restablecimiento de|recuperación de|redefinição de|recuperação de";
const NAMES_WORK = new RegExp(
  `(?:${SECRET})(?:[\\s-]+(?:${WORK_AFTER}))+[.!]?$|(?<!\\p{L})(?:${WORK_BEFORE})(?:\\s+(?:the|la))?\\s+(?:${SECRET})[.!]?$`,
  "iu",
);
// "The password for the portal is lavender" gives one away at any length.
const TELLS_SECRET = new RegExp(
  `(?:${SECRET})(?![\\p{L}\\p{N}])(?![\\s-]+(?:${WORK_AFTER})(?!\\p{L})).*\\s(?:is|was|are|were|es|era|est|était|ist|war|é|هي|هو|كانت)\\s+\\S`,
  "iu",
);
const SHORT = 4;
const LABEL = 6;

const wordsIn = (text: string) => text.split(/\s+/u).length;
const digitsIn = (text: string) => text.match(/\p{Nd}/gu)?.length ?? 0;

const mayHoldValue = (line: string) =>
  SIGN_OR_NUMBER.test(line) || CODE.test(line) || OWN.test(line);

const saysSecret = (line: string) =>
  TELLS_SECRET.test(line) ||
  (wordsIn(line) <= SHORT && NAMES_SECRET.test(line) && !NAMES_WORK.test(line));

const CENTURY = "(?:19|20|١٩|٢٠|۱۹|۲۰)";
const YEAR = `${CENTURY}\\p{Nd}{2}`;
const alone = (shape: string) => new RegExp(`(?<!\\p{Nd})(?:${shape})(?!\\p{Nd})`, "gu");
// "1,200,000" and "2019-2021" count things and years, and name no one.
const COUNTS = alone(`\\p{Nd}{1,3}(?:[,٬]\\p{Nd}{3})+|${YEAR}\\s*[-–/]\\s*${YEAR}`);
// "12 000 000" and "50000" in a sentence. An ID ends in so many zeros about once in a thousand.
const ROUND = /(?<!\p{Nd}\s?)\p{Nd}{1,3}(?:\s\p{Nd}{3})*(?:\s?[0٠۰]{3})+(?!\s?\p{Nd})/gu;
// "2021-03-01", "1/3/2021", "1 March 2021" and "March 1, 2021", which only a birth makes private.
const DAY = "\\p{Nd}{1,2}";
const DATES = alone(
  `${YEAR}([-/.])${DAY}\\1${DAY}|${DAY}([-/.])${DAY}\\2${YEAR}|${DAY}\\.? (?:de )?\\p{L}{3,}\\.? (?:de )?${YEAR}|\\p{L}{3,}\\.? ${DAY},? ${YEAR}`,
);
const LONG_NUMBER = /\p{Nd}(?:[ -]?\p{Nd}){7,}/u;

const holdsDate = (line: string) => line.search(DATES) >= 0;

/** Whether `line` holds what an ID or a card looks like, whatever it is called. */
function holdsNumber(line: string): boolean {
  const written = line.replaceAll(COUNTS, " ").replaceAll(DATES, " ");
  // A round number with no word beside it may still be all there is of an ID.
  const left = (/\p{L}/u.test(written) ? written.replaceAll(ROUND, " ") : written).trim();
  if (LONG_NUMBER.test(left)) return true;
  const runs = left.match(/[\p{L}\p{Nd}]+/gu) ?? [];
  if (runs.some((run) => /\p{L}/u.test(run) && digitsIn(run) >= 6)) return true;
  const words = runs.filter((run) => digitsIn(run) === 0).length;
  // "4271", "Room 42710", and "lavender!7" on a line of its own.
  if (words <= 1 && digitsIn(left) >= (words === 0 ? 4 : 5)) return true;
  return wordsIn(left) <= 2 && CODE.test(left);
}

const splitAt = (text: string, end: RegExp) =>
  text
    .split(end)
    .map((part) => part.trim())
    .filter((part) => part !== "");
const linesOf = (text: string) => splitAt(text, /[\n\r]+/u);
const partsOf = (text: string) => splitAt(text, /[\n\r]+|(?<=[.!?؟])\s+/u);

// The reader refuses a text over 2,000 characters, so a longer one is read in pieces. Each piece
// begins with the end of the one before, so no name is cut from the words beside it.
const PIECE = 1_900;
const OVERLAP = 300;
function piecesOf(text: string): string[] {
  const pieces: string[] = [];
  for (let from = 0; from === 0 || from + OVERLAP < text.length; from += PIECE - OVERLAP)
    pieces.push(text.slice(from, from + PIECE));
  return pieces;
}

/** `text` and each line of it, where they could hold a value. "Passport no. 1234567" is no two sentences. */
const wholeOf = (text: string) =>
  [text, ...linesOf(text)].filter((each) => SIGN_OR_NUMBER.test(each)).flatMap(piecesOf);

/**
 * The texts the reader must let pass before `lines` under `heading` go. A number or a date stands
 * apart from its name, as under the title "Passport", so each short line is read as its name too.
 */
function toRead(heading: string, lines: readonly string[], skills: readonly string[] = []) {
  const said = lines.flatMap(partsOf);
  const parts = [...said, ...skills];
  const names = [heading, ...parts.filter((part) => wordsIn(part) <= LABEL)];
  const numbers = [heading, ...parts].filter(holdsNumber);
  // By line, as "14. Mai 1990" is two parts.
  const dated = [heading, ...lines.flatMap(linesOf), ...skills].some(holdsDate);
  return [
    ...lines.flatMap(wholeOf),
    ...parts.filter((part) => saysSecret(part) || mayHoldValue(part)),
    ...(numbers.length > 0 ? [...names, ...numbers].map((name) => `number ${name}`) : []),
    ...(dated ? names.map((name) => `date ${name}`) : []),
  ];
}

const textsOfEntry = ({ title, org, bullets, skills }: StoredEntry) => {
  const heading = `${title}, ${org}`;
  const itself = mayHoldValue(heading) ? [heading] : [];
  const secret = IS_SECRET.test(title.trim()) && !NAMES_WORK.test(title.trim()) ? [title] : [];
  return [...itself, ...secret, ...toRead(heading, bullets, skills)];
};

/** Those of `items` whose every text passes, in one read, so its time limit holds for them all. */
async function passing<Item>(
  items: readonly Item[],
  textsOf: (item: Item) => readonly string[],
  signal?: AbortSignal,
): Promise<Item[]> {
  const read = items.map((item) => ({ item, texts: textsOf(item) }));
  const questions = read.flatMap(({ texts }) => texts.map((question) => ({ question })));
  const passed = new Set((await savedForAgent(questions, signal)).map(({ question }) => question));
  return read
    .filter(({ texts }) => texts.every((text) => passed.has(text)))
    .map(({ item }) => item);
}

/** Those of `entries` that hold no fact only the person may give. One the reader had no time for is left out. */
export const shareable = async (entries: readonly StoredEntry[], signal?: AbortSignal) =>
  passing(entries, textsOfEntry, signal);

/** Those of `saved` whose question the agent may be handed and whose answer holds no such fact. */
export const shareableAnswers = async <
  Saved extends { readonly question: string; readonly answer: string },
>(
  saved: readonly Saved[],
  signal?: AbortSignal,
) => passing(saved, ({ question, answer }) => [question, ...toRead(question, [answer])], signal);
