// The dates the text of a CV writes (ARCHITECTURE §7, step 1). A month counts only beside its own
// year, and a year also as the short end of a range, as in 2019-21.
import { placesOf, plain } from "./cv-plain.ts";

// Arabic has three sets of month names: Egypt and the Gulf, the Levant and Iraq, and the Maghreb,
// where Morocco and Algeria differ too.
const ARABIC = ["ar-EG", "ar-SY", "ar-MA", "ar-DZ"];
const MORE_NAMES: Readonly<Record<number, readonly string[]>> = { 9: ["sept"] };

/** The names of a month, whole and short, in `languages`, in the plain form of the text. */
function monthNames(month: number, languages: readonly string[]): string[] {
  const day = new Date(Date.UTC(2021, month - 1, 15));
  const names = Intl.DateTimeFormat.supportedLocalesOf([...languages]).flatMap((language) =>
    (["long", "short"] as const).map((style) =>
      new Intl.DateTimeFormat(language, { month: style, timeZone: "UTC" }).format(day),
    ),
  );
  return [...names, ...(MORE_NAMES[month] ?? [])].map((name) => plain(name).replace(/\.$/, ""));
}

const languagesOf = (language: string): string[] => {
  try {
    return [...new Set([...Intl.getCanonicalLocales(language), "en", ...ARABIC])];
  } catch {
    // The agent names the language in any words, and these are read in any case.
    return ["en", ...ARABIC];
  }
};

// "March 2021", "March 15, 2021", "March of 2021" and "Mar '21".
const YEAR_AFTER =
  /^[ .,،/-]*(?:\d{1,2}(?:st|nd|rd|th)?[ .,،]+)?(?:(?:of|de|del|عام|سنة|من) +)?(?:(\d{4})|'(\d{2}))(?!\d)/u;
// "March to June 2021", where both months are of one year.
const SHARED_YEAR = /^[ .]*(?:-|to|until|till|الى|حتى|bis|à|a) *(?:\p{L}+\.? +){1,2}(\d{4})(?!\d)/u;
// "2020 March", but not the end of another range, as in "2019-2020 March".
const OWN_YEAR = /(?<!\d|\d *- *)(\d{4}) +$/u;
const RUNS_ON = /^[ .]*(?:-|(?:to|until|till|الى|حتى|bis|à|a) )/u;
const YEAR_BEFORE = /(?<!\d)(\d{4})[ ,،/]*$/u;

/** A year written with its last two digits, as in '21. */
const inFull = (short: string): string => `${Number(short) <= 40 ? "20" : "19"}${short}`;

/** The year a month's name goes with, from the text on each side of it. */
function yearBeside(before: string, after: string): string | undefined {
  // In "2020 March to June 2021" the later year is of the range's end.
  const own = OWN_YEAR.exec(before)?.[1];
  if (own !== undefined && RUNS_ON.test(after)) return own;
  const [, whole, short] = YEAR_AFTER.exec(after) ?? [];
  if (whole !== undefined) return whole;
  if (short !== undefined) return inFull(short);
  return SHARED_YEAR.exec(after)?.[1] ?? YEAR_BEFORE.exec(before)?.[1];
}

/** Whether the text around a name leaves it a word, where Arabic may write "and" or "in" onto it. */
const isWord = (before: string, after: string): boolean =>
  !/^\p{L}/u.test(after) && (!/\p{L}$/u.test(before) || /(?:^|\P{L})[وبل]$/u.test(before));

// 2021-03-15, 15/03/2021 or 03/15/2021, 03/2021 and 2021/03. Each is read once and whole, so no
// month goes with the year of the date beside it. A slash joins closer than a dash: the month of
// 2019-03/2020 is of 2020. 2020-03-2021 can mean either year.
const NUMBERED = [
  /(?<fromYear>\d{4})(?<alike>[./-])(?<between>\d{1,2})\k<alike>(?<toYear>\d{4})(?![./-]\d)/,
  /(?<ymdYear>\d{4})(?<same>[./-])(?<ymdMonth>\d{1,2})\k<same>\d{1,2}(?![./]\d{4}(?![./-]\d))/,
  /(?<one>\d{1,2})[./-](?<other>\d{1,2})[./-](?<dayYear>\d{4})/,
  /(?<month>\d{1,2})(?:[.-]| ?\/ ?)(?<year>\d{4})/,
  /(?<firstYear>\d{4})(?:[.-]| ?\/ ?)(?<lastMonth>\d{1,2})(?!\d|[./]\d{4}(?![./-]\d)|(?<next>[./])\d{1,2}\k<next>\d{4})/,
];
const DATES = new RegExp(
  `(?<!\\d)(?:${NUMBERED.map(({ source }) => source).join("|")})(?!\\d)`,
  "g",
);

/** The months `words` write as numbers, each as YYYY-MM. */
function numbered(words: string): ReadonlySet<string> {
  const found = new Set<string>();
  const add = (year = "", month = "") => {
    if (Number(month) >= 1 && Number(month) <= 12)
      found.add(`${year}-${String(Number(month)).padStart(2, "0")}`);
  };
  for (const { groups = {} } of words.matchAll(DATES)) {
    add(groups["fromYear"], groups["between"]);
    add(groups["toYear"], groups["between"]);
    add(groups["ymdYear"], groups["ymdMonth"]);
    add(groups["dayYear"], groups["one"]);
    add(groups["dayYear"], groups["other"]);
    add(groups["year"], groups["month"]);
    add(groups["firstYear"], groups["lastMonth"]);
  }
  return found;
}

// "2019-21", but not the start of another date: the 05 of 2001-05-17 and of 04/2001-05/2003, and the
// 17 of 01/05/2001-17/06/2003. In 2008-11/2012-15 the 11 is such an end, as 2012 starts a range,
// where the 08 of 2001-05-2003-08 can be a month.
const DATE_ON =
  /\d{2}[./-]\d{1,2}[./-]\d{4}|(?:0\d|1[0-2])[./-](?:\d{1,2}(?!\d)|\d{4}(?![./-](?:(?!0\d|1[0-2])\d{2}|\d{4})(?![\d./-])))/;
const SHORT_END = new RegExp(
  `(?<!\\d)(\\d{2})(\\d{2}) ?[-/] ?'?(?!${DATE_ON.source})(\\d{2})(?!\\d)`,
  "g",
);

/** The years `words` write, whole or as the short end of a range. */
function yearsIn(words: string): ReadonlySet<string> {
  const whole = [...words.matchAll(/(?<!\d)\d{4}(?!\d)/g)].map(([year]) => year);
  const ends = [...words.matchAll(SHORT_END)].flatMap(([, century, from = "", to = ""]) =>
    to > from ? [`${century}${to}`] : [],
  );
  const short = [...words.matchAll(/'(\d{2})(?!\d)/g)].map(([, year = ""]) => inFull(year));
  return new Set([...whole, ...ends, ...short]);
}

/** Tells which dates `words`, in their plain form, write. */
export function datesIn(words: string, language: string) {
  const [years, months] = [yearsIn(words), numbered(words)];
  const languages = languagesOf(language);
  const isNamed = (year: string, month: number): boolean =>
    monthNames(month, languages).some((name) =>
      placesOf(words, name).some(
        ({ before, after }) => isWord(before, after) && yearBeside(before, after) === year,
      ),
    );
  /** `date` as far as the text writes it: with its month, its year alone, or nothing of it. */
  return (date: string): string | undefined => {
    const [year = "", month] = date.split("-");
    if (month !== undefined && (months.has(date) || isNamed(year, Number(month)))) return date;
    return years.has(year) ? year : undefined;
  };
}
