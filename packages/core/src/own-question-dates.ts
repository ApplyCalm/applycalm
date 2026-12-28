// The words of a date in a question of a form, which one form asks and the next does not. The names
// come from the system for each language, and those a sentence bends stand here.

/** Names of months and days as a sentence bends them, where the language does. */
const BENT: Readonly<Record<string, string>> = {
  // "May" alone begins many questions, so what stands before it tells the month.
  en: "=in may, =by may, =from may, =of may, =until may, =till may, =before may, =after may, =since may, =during may, =next may, =this may, =mid may, =early may, =late may",
  az: "=may ayı, =may ayında, =mayda, =mayın",
  hr: "siječnj, veljač, ožujk, travnj, svibnj, lipnj, srpnj, rujn, listopad, =studenog, =studenoga, =studenom, prosinc, srijedu, subotu, nedjelju",
  cs: "lednu, ledna, únoru, února, březnu, března, dubnu, dubna, květnu, května, červnu, června, července, srpnu, srpna, říjnu, října, listopad, prosinci, prosince, pondělí, středu, sobotu, neděli",
  fi: "helmikuu, maaliskuu, huhtikuu, toukokuu, kesäkuu, heinäkuu, elokuu, syyskuu, lokakuu, marraskuu, joulukuu, tammikuu",
  el: "ιανουαρί, ιανουάρι, φεβρουαρί, φεβρουάρι, μαρτίου, μάρτιο, απριλί, απρίλι, μαΐου, μάιο, ιουνί, ιούνι, ιουλί, ιούλι, αυγούστ, αύγουστ, σεπτεμβρί, σεπτέμβρι, οκτωβρί, οκτώβρι, νοεμβρί, νοέμβρι, δεκεμβρί, δεκέμβρι",
  hu: "szerdá",
  lv: "janvār, februār, =martā, =martu, aprīl, maijā, maiju, jūnij, jūlij, septembr, oktobr, novembr, decembr, pirmdien, otrdien, trešdien, ceturtdien, piektdien, sestdien, svētdien",
  lt: "=sausio, =sausį, =vasario, =vasarį, =kovo, =kovą, baland, geguž, biržel, =liepos, =liepą, rugpjū, rugsėj, spalio, spalį, lapkri, gruod, pirmadien, antradien, trečiadien, ketvirtadien, penktadien, šeštadien, sekmadien",
  pl: "styczni, lutym, lutego, marcu, marca, kwietni, =maju, =maja, czerwc, lipc, sierpni, wrześni, październik, listopad, grudni, środę, sobotę, niedzielę, poniedziałk, wtork, czwartk, piątk",
  ru: "январ, феврал, =марте, =марта, апрел, =мае, =мая, июн, июл, август, сентябр, октябр, ноябр, декабр, =среду, =среды, =пятницу, =субботу, понедельник, воскресень",
  sr: "јануар, фебруар, =марту, =марта, април, =мају, =маја, =јуну, =јуна, =јулу, =јула, август, септембр, октобр, новембр, децембр, =среду, =суботу, =недељу, понедељ, januar, februar, =martu, april, =maju, =maja, =junu, =juna, =julu, =jula, avgust, septembr, oktobr, novembr, decembr, =sreda, =sredu, =subota, =subotu, =nedelju, ponedelj, =utorak, četvrtak, =petak",
  sk: "január, február, =marci, =marca, =máji, =mája, septembr, októbr, novembr, decembr, =stredu, =sobotu, =nedeľu, =júni, =júna, =júli, =júla",
  tr: "çarşambaya",
  uk: "січн, =лютого, =лютому, березн, квітн, травн, червн, липн, серпн, вересн, жовтн, листопад, грудн, =середу, =п'ятницю, =пʼятницю, =суботу, =неділю, понеділк, вівтор, четвер",
};

const day = (at: number) => new Date(Date.UTC(2023, 0, at));
/** A day of each month, and each day of one week. */
const NAMED = [
  { what: { month: "long" }, days: Array.from({ length: 12 }, (_, month) => day(31 * month + 1)) },
  { what: { weekday: "long" }, days: Array.from({ length: 7 }, (_, at) => day(at + 1)) },
] as const;

/** The months and the weekdays in `language`, as "March" and "mardi". */
const namesIn = (language: string): readonly string[] =>
  NAMED.flatMap(({ what, days }) => {
    const format = new Intl.DateTimeFormat(language, { ...what, timeZone: "UTC" });
    return days.map((one) => format.format(one));
  });

/** What counts from the day it is asked, as "next week" and "morgen". */
function countedIn(language: string): readonly string[] {
  const format = new Intl.RelativeTimeFormat(language, { numeric: "auto" });
  return (["day", "week", "month", "year"] as const)
    .flatMap((unit) => [-1, 0, 1].map((many) => format.format(many, unit)))
    .filter((words) => !/\p{Nd}/u.test(words));
}

/** Every word of a date in `languages`, as own-question-words.ts writes its words. */
export const dateWords = (languages: readonly string[]): readonly string[] => [
  ...new Set([
    ...languages.flatMap((one) => [...namesIn(one), ...countedIn(one)]).map((name) => `=${name}`),
    ...languages.flatMap((one) => (BENT[one] ?? "").split(", ").filter((word) => word !== "")),
  ]),
];
