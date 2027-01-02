// The short names of a country's private numbers that say something else in English, as NIS is
// Israel's money and BSN a nurse's degree (ARCHITECTURE §4.4). One is read over only where the words
// around it say plainly which it is. In doubt it stays the name of a number, which a person fills.
import { hasOnlyEnglish, isEnglish, isEnglishWord, wordsOf } from "./english.ts";

/** A short name and what shows that it says something else, read in any letter case. */
interface Other {
  readonly name: RegExp;
  readonly shows: RegExp;
}

const MONEY =
  "(?:salar(?:y|ies)|pay|paid|wages?|compensation|remuneration|rates?|earn(?:ings?)?|income|expectations?|budget|bonus|amount|fees?|price|gross|net|monthly|month|yearly|year|annual|annually|hourly|hour)";
const NURSE = "(?:rn|lpn|adn|asn|msn|dnp|fnp|np|nurs(?:e|es|ing))";
const STUDY =
  "(?:degrees?|diplomas?|program(?:me)?s?|graduates?|majors?|exams?|curriculum|baccalaureate)";
const OTHERS: readonly Other[] = [
  {
    name: /\bNIS\b/gi,
    shows: new RegExp(
      String.raw`\b${MONEY}\b[^.?!]{0,40}(?:\bin |[(\[,/:–—-]) ?NIS\b|\b${MONEY} NIS\b|\bNIS ?(?:/ ?)?(?:per|${MONEY})\b|\d[\d.,]{2,}k? ?NIS\b|₪|\bILS\b|\bshekels?\b`,
      "i",
    ),
  },
  { name: /\bNIS[ -]?2\b/gi, shows: /\bNIS[ -]?2(?: directive)?\b/i },
  { name: /\bNIS\b/gi, shows: /\bNIS (?:directive|compliance)\b/i },
  {
    name: /\b(?:BSN|CNP)\b/gi,
    shows: new RegExp(
      String.raw`\b(?:${NURSE}|BSN (?:${STUDY}|graduation)|accredited|bachelor(?:'?s)?)\b`,
      "i",
    ),
  },
  {
    name: /\bCNP\b/gi,
    shows: /\bCNP (?:licen[cs]e[ds]?|certifi(?:ed|cates?|cations?)|exam|degree)\b/i,
  },
  { name: /\bOIB\b/gi, shows: new RegExp(String.raw`\bOIB ${STUDY}\b`, "i") },
  {
    name: /\bKTP\b/gi,
    shows: new RegExp(
      String.raw`\bKTP (?:associates?|projects?|partnerships?|supervisors?|${STUDY})\b`,
      "i",
    ),
  },
  {
    name: /\bCPF\b/gi,
    shows:
      /\bCPF contributions?\b|\b(?:with|without|plus|including|excluding|inclusive of|exclusive of|employer(?:'s)?) CPF\b/i,
  },
  { name: /\bBLZ\b/gi, shows: /\bcountry\b/i },
  { name: /\bparol\b/gi, shows: /\bparol evidence\b/i },
];
// The plural of PI, a principal investigator, and Northern Ireland's, by the letters they are written
// in, and a pen's nib, which no one writes so for a number.
const BY_LETTERS = /\bPI['’]?s\b|\bNI['’]s\b|\bnibs?\b/g;

// What speaks of a number or an identity, but for a count.
const OF_A_NUMBER =
  /\bnumbers?\b(?! of\b)|[#№]|\bno\.|\bno$|\b(?:nr|num|id|identity|identification|insurance|social|security|national|citizens?|registration|payroll|administration|personnel)\b/i;

// A whole label that asks for an amount in NIS and says to write it in numbers. With any word more,
// as in "For salary payment, fill in NIS (numbers only)", it may ask for the number of that name.
const AMOUNT_IN_NIS = new RegExp(
  String.raw`^\s*(?:(?:your|the|expected|current|desired|preferred|target|minimum|maximum|average|last|monthly|yearly|annual|hourly|daily|weekly|gross|net|base|basic|total) )*` +
    String.raw`(?:salar(?:y|ies)|pay|wages?|rate|compensation|remuneration|earnings|income)(?: (?:expectations?|requirements?|range))?` +
    String.raw` in NIS(?: (?:per|a) (?:month|year|hour|day|week))?\s*[([,;:.–—-]\s*` +
    String.raw`(?:please )?(?:(?:enter|type|use|write) )?(?:(?:whole )?numbers only|only (?:whole )?numbers)(?: please)?[\s)\].*✱:]*$`,
  "i",
);

const PINCODE = /\bpin(?:-?codes?)?\b/gi;
const PLACE =
  /\b(?:zip|postal|post ?codes?|address|area|city|town|village|locality|location|residence|residential|district|state|region|country)\b/i;
const PLACE_AROUND = /\b(?:zip|postal|post ?codes?|address)\b/i;
const SECRET =
  /\b(?:cards?|bank\w*|atm|security|verif\w*|confirm\w*|sent|send|sms|text|phone|mobile|log ?in|sign ?in|secret|password|e-?mail|account|app|access|personal)\b/i;

// Serbia's city, which a list of cities may write without its mark.
const CITY = /(?<![\p{L}\p{M}\p{N}])Ni[sš](?![\p{L}\p{M}\p{N}])/gu;
const ALL_CAPITALS = /(?<![\p{L}\p{M}\p{N}])\p{Lu}{2,5}(?![\p{L}\p{M}\p{N}])/gu;

/** Whether at least half the words of `text` are English, and it has any. */
function isMostlyEnglish(text: string): boolean {
  const words = wordsOf(text);
  return words.length > 0 && words.filter(isEnglishWord).length * 2 >= words.length;
}

/** Whether the pincode in `text` is one of an address, by its own words or by those `around` it. */
const isPostal = (text: string, around: readonly string[]): boolean => {
  const rest = text.replaceAll(PINCODE, " ");
  const all = [rest, ...around].join(" \n ");
  return (
    !SECRET.test(all) &&
    ((PLACE.test(rest) && isMostlyEnglish(rest)) ||
      (!/\p{L}/u.test(rest) && around.some((one) => PLACE_AROUND.test(one) && isEnglish(one))))
  );
};

/** What tells how a short name is meant, besides its own text. */
export interface Around {
  /** Whether the text names an answer, as a radio's name does. */
  readonly option: boolean;
  /** The field's other names and its groups'. */
  readonly words: readonly string[];
}

/** `text` without the short names in it that plainly say something else than a private number. */
export function lessOthers(text: string, { option, words }: Around): string {
  if (AMOUNT_IN_NIS.test(text)) return text.replace(/\bNIS\b/i, " ");
  const said = isPostal(text, words) ? text.replaceAll(PINCODE, " ") : text;
  if (OF_A_NUMBER.test(said)) return said;
  const kept = option ? said.replaceAll(CITY, " ") : said;
  // An answer takes no number, so its short name is one of many things a person may have.
  const bare = kept.replaceAll(ALL_CAPITALS, " ").replaceAll(BY_LETTERS, " ");
  if (option && (!/\p{L}/u.test(bare) || hasOnlyEnglish(bare))) return bare;
  const plain = kept.replaceAll(BY_LETTERS, " ");
  const found = OTHERS.filter(({ shows }) => shows.test(plain));
  const less = found.reduce((so, { name }) => so.replaceAll(name, " "), plain);
  // Words of another language around it make it that language's.
  const around = found
    .reduce((so, { shows }) => so.replace(shows, " "), plain)
    .replaceAll(ALL_CAPITALS, " ");
  const alone = found.length > 0 && !/\p{L}/u.test(around);
  return alone || isMostlyEnglish(around) ? less : kept;
}
