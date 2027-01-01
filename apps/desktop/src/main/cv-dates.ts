// The dates the text of a CV writes (ARCHITECTURE §7, step 1). A month counts only beside its own
// year.
import { languageAsCode } from "@applycalm/core/languages";
import { placesOf, plain } from "./cv-plain.ts";
import { inFull, namesIn, yearsIn } from "./cv-years.ts";

// Arabic has three sets of month names: Egypt and the Gulf, the Levant and Iraq, and the Maghreb,
// where Morocco and Algeria differ too.
const ARABIC = ["ar-EG", "ar-SY", "ar-MA", "ar-DZ"];
const MORE_NAMES: Readonly<Record<number, readonly string[]>> = { 9: ["sept"] };

/** The names of a month, whole and short, in `languages`, in the plain form of the text. */
function monthNames(month: number, languages: readonly string[]): string[] {
  const day = new Date(Date.UTC(2021, month - 1, 15));
  const names = Intl.DateTimeFormat.supportedLocalesOf([...languages]).flatMap((language) =>
    (["long", "short"] as const).map((style) =>
      // Persian and Thai count in calendars of their own, and the number is of this one's month.
      new Intl.DateTimeFormat(language, {
        month: style,
        timeZone: "UTC",
        calendar: "gregory",
      }).format(day),
    ),
  );
  return [...names, ...(MORE_NAMES[month] ?? [])].map((name) => plain(name).replace(/\.$/, ""));
}

const languagesOf = (language: string): string[] => {
  try {
    return [...new Set([...Intl.getCanonicalLocales(languageAsCode(language)), "en", ...ARABIC])];
  } catch {
    // The agent can name the language in words nobody knows, and these are read in any case.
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
/** How far before a month's name its year is looked for. */
const NEAR = 60;

/**
 * Whether the year after the dash starts the range's end, and the month is of the year before it, in
 * a text that names its months as `name` does. "2020, March - 2021, June" is so, but not
 * "Dec-2020, Mar-2021", where the year before has its own month, nor a "Mar-2021" with none after it.
 */
const goesBack = (name: string) => {
  const later = String.raw`(?:\d{4}|'\d{2})(?!\d)`;
  const yearOn = new RegExp(`^\\.?(?: +- *| *- +|-(?=${later}[ ,،/]+${name}))${later}`, "u");
  const day = String.raw`(?:\d{1,2}(?:st|nd|rd|th)?[ ,.]+)?(?:of )?`;
  const dated = new RegExp(String.raw`(?:\d[./-]|${name}[ .,-]*${day})\d{4}[ ,،/]*$`, "u");
  return (before: string, after: string) => yearOn.test(after) && !dated.test(before);
};

/** The year a month's name goes with, from the text on each side of it. */
function yearBeside(
  before: string,
  after: string,
  isBack: ReturnType<typeof goesBack>,
): string | undefined {
  // In "2020 March to June 2021" the later year is of the range's end.
  const own = OWN_YEAR.exec(before)?.[1];
  if (own !== undefined && RUNS_ON.test(after)) return own;
  const near = isBack(before, after) ? YEAR_BEFORE.exec(before)?.[1] : undefined;
  if (near !== undefined) return near;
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

/** Tells which dates `words`, in their plain form, write. */
export function datesIn(words: string, language: string) {
  const languages = languagesOf(language);
  const names = Array.from({ length: 12 }, (_, at) => monthNames(at + 1, languages));
  const name = namesIn(names.flat());
  const [years, months, isBack] = [yearsIn(words, name), numbered(words), goesBack(name)];
  const isNamed = (year: string, month: number): boolean =>
    (names[month - 1] ?? []).some((each) =>
      placesOf(words, each).some(
        ({ before, after }) =>
          isWord(before, after) && yearBeside(before.slice(-NEAR), after, isBack) === year,
      ),
    );
  /** `date` as far as the text writes it: with its month, its year alone, or nothing of it. */
  return (date: string): string | undefined => {
    const [year = "", month] = date.split("-");
    if (month !== undefined && (months.has(date) || isNamed(year, Number(month)))) return date;
    return years.has(year) ? year : undefined;
  };
}
