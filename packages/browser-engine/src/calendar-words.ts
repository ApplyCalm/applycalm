// The words of an arrow that turns a calendar by a month, in every language the guard has a table of
// (guard/languages), and what the marks a page writes on a part say of a press on it. A part is an
// arrow only when each of its words stands here (calendar-proof.ts), so a word that is missing leaves
// a calendar to the person. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { foldedWords } from "./guard/fold.ts";
import { doesMore } from "./guard/steps.ts";
import { isOne, wordsOf } from "./guard/words.ts";

/** Which way an arrow turns a calendar. */
export type Way = "next" | "previous";

/** What the words or the marks of a part say, when none of them says anything else. */
export interface Says {
  readonly ways: readonly Way[];
  readonly month: boolean;
  /** Whether it turns more than a month, as the double arrow beside the other does. */
  readonly longer: boolean;
}

const setIn = (words: string): ReadonlySet<string> => new Set(words.split(" ").map(foldedWords));

// The tables' words for a step also say "continue", which is a form's word and no calendar's, so
// these are the ones of them that say "next", with the short ones jQuery UI's translations use.
const WAYS: Readonly<Record<Way, ReadonlySet<string>>> = {
  next: setIn(
    "next تالي قادم مقبل növbəti sonrakı irəli পরবর্তী পরের আগামী следващ следващия следващият напред sljedeći sljedeća dalje další následující později næste volgende järgmine järgnev järgmise seuraava seuraavaan suivant suivante prochain nächster nächste nächsten nächstes vor επόμενος επόμενη επόμενο επόμενου הבא अगला अगले आगामी következő előre berikutnya selanjutnya maju successivo prossimo succ 次 次へ 다음 nākamais nākamie nākamo kitas kitą pirmyn seterusnya depan selepas neste بعدی بعد آینده następny próximo próxima seguinte următoarea următorul următoare следующий след вперед следећи sledeći nasledujúci ďalší siguiente sig nästa ถัดไป sonraki ileri gelecek наступний اگلا اگلے tiếp theo sau",
  ),
  previous: setIn(
    "prev previous سابق ماضي əvvəlki geri পূর্ববর্তী আগের গত предишен предишния предишният назад prethodni prethodna natrag předchozí dříve minulý forrige vorige eelmine eelnev edellinen edelliseen précédent précédente vorheriger vorherige vorherigen zurück προηγούμενος προηγούμενη προηγούμενο προηγούμενου הקודם पिछला पिछले előző vissza sebelumnya mundur precedente prec indietro 前 前へ 이전 지난 iepriekšējais iepriekšējo iepr ankstesnis ankstesnį atgal sebelum lepas قبلی قبل گذشته poprzedni anterior precedentă anterioară предыдущий пред претходни predchádzajúci ant föregående förra ก่อนหน้า ย้อน önceki попередній پچھلا پچھلے trước",
  ),
};
// The same with the month, as the languages that write no space between words say it.
const MONTHLY: typeof WAYS = {
  next: setIn(
    "下月 下个月 下個月 下一月 下一个月 下一個月 翌月 次月 来月 次の月 다음달 เดือนถัดไป เดือนหน้า",
  ),
  previous: setIn(
    "上月 上个月 上個月 上一月 上一个月 上一個月 前月 先月 前の月 이전달 지난달 เดือนก่อนหน้า เดือนก่อน เดือนที่แล้ว",
  ),
};
const MONTH = setIn(
  "month شهر ay মাস месец mjesec měsíc måned maand kuu kuukausi kuukauteen mois monat μήνας μήνα חודש החודש महीना महीने माह hónap bulan mese 月 달 월 mēnesis mēnesi mėnuo mėnesį ماه miesiąc mês lună luna месяц mesec mesiac mes månad เดือน місяць مہینہ مہینے tháng",
);
// Arabic's feminine goes with a year, a step or a page, as a month is masculine there.
const FEMININE: typeof WAYS = {
  next: setIn("تاليه قادمه مقبله"),
  previous: setIn("سابقه ماضيه"),
};
const LONGER = setIn(
  "year years decade decades century super سنه سنوات عام اعوام عقد il বছর година godina rok år jaar aasta vuosi an année jahr έτος שנה वर्ष साल év tahun anno 年 년 gads metai سال ano an год рік leto año ปี yıl năm سال",
);
// Small words of a name, and the names of the drawn signs that a font writes as text.
const AROUND = setIn(
  "go to the move switch navigate forward forwards backward backwards back show view calendar date navigation chevron arrow keyboard ios الي انتقل انتقال اذهب ذهاب عرض تقويم zum zur gehe au aller le la ir al a vai",
);
const SIDE = /^(?:left|right)$/;
// The other buttons of a calendar. None of them is ever pressed.
const ASIDE = setIn("today clear close اليوم مسح اغلاق");

const MONTHS = [MONTH, MONTHLY.next, MONTHLY.previous];

/** What `label` says, when every word of it is one of an arrow. */
export function arrowWords(label: string): Says | undefined {
  const words = foldedWords(label)
    .split(" ")
    .filter((word) => word !== "");
  const names = (way: Way) =>
    words.some((word) => [WAYS, MONTHLY, FEMININE].some((of) => isOne(word, of[way])));
  const longer = [LONGER, FEMININE.next, FEMININE.previous];
  const all = [...MONTHS, ...longer, WAYS.next, WAYS.previous, AROUND];
  const isKnown = (word: string) => SIDE.test(word) || all.some((of) => isOne(word, of));
  if (!words.every(isKnown)) return undefined;
  const ways = (["next", "previous"] as const).filter(names);
  const month = words.some((word) => MONTHS.some((of) => isOne(word, of)));
  return { ways, month, longer: words.some((word) => longer.some((of) => isOne(word, of))) };
}

const NEXT = new Set(["next"]);
const PREVIOUS = new Set(["prev", "previous"]);
// What a part of a form is called in code, which the guard's words for a press leave out.
const OF_A_FORM = new Set(
  "step steps stepper wizard page pages section question form publish post".split(" "),
);

/**
 * What the `marks` say that a page wrote on a part for its own scripts and styles, as "nextMonth" and
 * "picker__nav--next", or nothing when a word of them sends, saves, pays or goes a step on. Most of
 * them are names of the page's own, so an unknown one says nothing.
 */
export function marksSay(marks: string): Says | undefined {
  const words = new Set(wordsOf(marks.replaceAll(/(\p{Ll})(\p{Lu})/gu, "$1 $2")));
  const [next, previous] = [NEXT, PREVIOUS].map((of) => [...words].some((word) => of.has(word)));
  const more = (word: string) =>
    !NEXT.has(word) && !PREVIOUS.has(word) && (OF_A_FORM.has(word) || doesMore(word));
  if ([...words].some(more)) return undefined;
  const ways = [
    ...(next === true ? ["next" as const] : []),
    ...(previous === true ? ["previous" as const] : []),
  ];
  const longer = [...words].some((word) => LONGER.has(word));
  return { ways, month: words.has("month"), longer };
}

/** Whether a button that says `label` is for today, or empties or closes a calendar. */
export const isAside = (label: string): boolean =>
  foldedWords(label)
    .split(" ")
    .every((word) => isOne(word, ASIDE));
