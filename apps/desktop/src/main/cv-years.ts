// The years the text of a CV writes, whole or as the short end of a range, as in 2019-21
// (ARCHITECTURE §7, step 1). The end of 2008-11 may be a month too. It is no year where a date or an
// open end stands on its other side, so the person is asked.

/** A year written with its last two digits, as in '21. */
export const inFull = (short: string): string => `${Number(short) <= 40 ? "20" : "19"}${short}`;

/** The names of the months as a pattern, the longest first, as a name may begin another. */
export const namesIn = (names: readonly string[]): string => {
  const each = names
    .toSorted((one, other) => other.length - one.length)
    .map((name) => name.replaceAll(/[\\^$.*+?()[\]{}|]/g, String.raw`\$&`));
  return String.raw`(?<!\p{L})(?:${each.join("|")})(?!\p{L})`;
};

// "2019-21", but not the start of another date: the 05 of 2001-05-17 and of 04/2001-05/2003, and the
// 17 of 01/05/2001-17/06/2003. In 2008-11/2012-15 the 11 is such an end, as 2012 starts a range,
// where the 08 of 2001-05-2003-08 can be a month.
const DATE_ON =
  /\d{2}[./-]\d{1,2}[./-]\d{4}|(?:0\d|1[0-2])[./-](?:\d{1,2}(?!\d)|\d{4}(?![./-](?:(?!0\d|1[0-2])\d{2}|\d{4})(?![\d./-])))/;

const MONTH = String.raw`(?:0[1-9]|1[0-2])(?!\d)`;
const TO =
  "(?:to|until|till|through|thru|up to|الى|حتى|لغاية|bis|à|a|au|hasta|até|fino a|tot|til|do|до|по)";
const JOIN = String.raw`(?: *[-→][-→ ]*(?:${TO} +)?| */ *| +${TO} +)`;
// Any words between two dates may join them, save those that name one beside the other.
const AND = "(?:and|or|then|و|او|ثم|et|ou|puis|und|oder|y|e|o|en|of|och|eller|og|и|или)";
const WORDS = String.raw`(?: +(?!${AND} )\p{L}[\p{L}']*){1,2} +`;
const NOW = String.raw`(?:(?:the )?(?:now|present|today|current|date|ongoing)|الان|الحاضر|اليوم|heute|jetzt|aujourd'hui|présent|presente|actualidad|oggi|heden)(?!\p{L})`;
const DAY = String.raw`\d{1,2}(?:st|nd|rd|th)?`;
// "2012-15" and "2012-2015", beside which another such pair is a range too.
const RANGE = String.raw`\d{4} ?[-/] ?(?:(?!${MONTH})\d{2}|\d{4})(?!\d)`;
const IN_NUMBERS = String.raw`\d{1,2} ?[./-] ?(?:\d{1,2} ?[./-] ?)?\d{4}(?!\d)`;
/** How far back the date before a range is looked for. */
const NEAR = 80;

/** What reads the short ends of ranges, in a text that names its months as `name` does. */
function shortEnds(name: string) {
  const dated = String.raw`\d{4} ?[-/] ?${MONTH}|${IN_NUMBERS}|${name}\.? \d{4}(?!\d)`;
  const named = String.raw`(?:${DAY}\.? )?${name}\.?,? (?:${DAY},? )?(?:of )?(?:\d{4}|'?\d{2})(?!\d)`;
  const after = `(?!${RANGE})(?:${String.raw`\d{4}(?!\d)|'\d{2}(?!\d)`}|${IN_NUMBERS}|${named}|${NOW})`;
  const before = String.raw`(?<!\d|\d{4} ?[-/] ?)(?:\d{4}(?: ?[-/] ?${MONTH}(?: ?[-/] ?\d{1,2})?)?|'\d{2})`;
  const startsRange = `${MONTH}(?:${JOIN}${after}|${WORDS}(?!${RANGE})(?:${dated}))`;
  return {
    ends: new RegExp(
      String.raw`(?<!\d)(\d{2})(\d{2}) ?[-/] ?'?(?!${DATE_ON.source}|${startsRange})(\d{2})(?!\d)`,
      "gu",
    ),
    isMonth: new RegExp(`^${MONTH}`),
    endsRange: new RegExp(String.raw`(?:${before}${JOIN}|(?<!\d)(?:${dated})${WORDS})$`, "u"),
  };
}

/** The years `words` write, in a text that names its months as `name` does. */
export function yearsIn(words: string, name: string): ReadonlySet<string> {
  const { ends, isMonth, endsRange } = shortEnds(name);
  const whole = [...words.matchAll(/(?<!\d)\d{4}(?!\d)/g)].map(([year]) => year);
  const short = [...words.matchAll(ends)].flatMap(
    ({ index, 1: century = "", 2: from = "", 3: to = "" }) => {
      const before = words.slice(Math.max(0, index - NEAR), index);
      return to > from && !(isMonth.test(to) && endsRange.test(before)) ? [`${century}${to}`] : [];
    },
  );
  const marked = [...words.matchAll(/'(\d{2})(?!\d)/g)].map(([, year = ""]) => inFull(year));
  return new Set([...whole, ...short, ...marked]);
}
