// The ways a field's words may read where Latin letters stand among Japanese, Chinese, Korean or
// Hindi ones, or a joiner stands inside a word, as Persian and Hindi write it. Such labels are the
// agent's, as the owner chose on 2026-12-23, so every rule reads them each way (ARCHITECTURE §4.4).

/** The letters Latin ones may stand beside in one word: Han, kana and Hangul. */
export const EAST_ASIAN = String.raw`\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}`;
const DEVANAGARI = String.raw`\p{sc=Devanagari}`;
const BESIDE = String.raw`[${EAST_ASIAN}${DEVANAGARI}]`;
const JOINERS = String.raw`[\u200C\u200D]`;
const letter = (script: string): string => String.raw`(?=\p{L})\p{sc=${script}}`;
// Persian and Urdu share Arabic's script, so a joiner is read by the script and not the language.
const between = (script: string): string =>
  String.raw`(?<=${letter(script)}\p{M}{0,4})${JOINERS}(?=${letter(script)})`;

/** A joiner between two letters of a script that writes it inside words. */
export const JOINED = new RegExp(`${between("Arabic")}|${between("Devanagari")}`, "gu");

/** How many joiners a word holds at most, so each may be read both ways. */
export const MOST_JOINERS = 3;
const EITHER = [false, true];
/** Whether the joiner `at` a place of the joined word `nth` in a text reads as a space. */
type Way = (nth: number, at: number) => boolean;
const WAYS: readonly Way[] = [
  // Every word alike,
  ...EITHER.flatMap((first) =>
    EITHER.flatMap((second) =>
      EITHER.map(
        (third): Way =>
          (_, at) =>
            [first, second, third][at] === true,
      ),
    ),
  ),
  // and any two of eight words in a row each in a way of its own, as their places differ in a bit.
  ...[1, 2, 4].flatMap((bit) =>
    EITHER.map(
      (on): Way =>
        (nth) =>
          ((nth & bit) === bit) === on,
    ),
  ),
];
const JOINED_WORD = new RegExp(
  String.raw`(?<![\p{L}\p{M}])[\p{L}\p{M}]+(?:${JOINERS}[\p{L}\p{M}]+)+`,
  "gu",
);
const JOINER = new RegExp(JOINERS, "gu");
// What Persian adds to a word after a joiner, as "of", "s" and "my" are, which no phrase of a
// table holds.
const ENDING = /\u200C(?:های?|هایی|ی|ای|ام|ات|اش)(?![\p{L}\p{M}])/gu;

/** `text` with each joiner inside a word as a space where `way` says so, and as nothing elsewhere. */
function joinedBy(text: string, way: Way): string {
  let nth = -1;
  return text.replaceAll(JOINED_WORD, (word) => {
    nth += 1;
    let at = -1;
    return word.replaceAll(JOINER, () => {
      at += 1;
      return way(nth, at) ? " " : "";
    });
  });
}

const LATIN = /\p{sc=Latin}/u;
const MAY_DIFFER = new RegExp(`${JOINERS}|${BESIDE}`, "u");
const OTHER = new RegExp(BESIDE, "u");
/** Whether `text` holds Latin letters and Japanese, Chinese, Korean or Hindi ones. */
export const inTwoScripts = (text: string): boolean => LATIN.test(text) && OTHER.test(text);

// Where one script ends and the other starts. The long mark "ー" has no script of its own.
const BORDER = new RegExp(
  String.raw`(?=${BESIDE})(?<=\p{sc=Latin}\p{M}{0,4})|(?=\p{sc=Latin})(?<=${BESIDE}[\p{M}ー]{0,4})`,
  "gu",
);
// The words that name a private thing together with one in English, as "Passport番号" and "口座No"
// do, in the languages whose letters may touch Latin ones.
const IN_ENGLISH: readonly (readonly [string, string])[] = [
  [
    "number",
    "番号 番號 号码 號碼 编号 編號 编码 編碼 号 號 ナンバー 번호 넘버 नंबर नम्बर संख्या क्रमांक",
  ],
  ["account", "口座 账户 帳戶 계좌 खाता खाते"],
  ["bank", "銀行 银行 은행 बैंक"],
  ["card", "カード 卡 카드 कार्ड"],
  ["credit", "クレジット 信用 신용 क्रेडिट"],
  ["code", "コード 代码 代碼 코드 कोड"],
  ["security", "セキュリティ 安全 보안 सुरक्षा"],
  ["passport", "パスポート 旅券 护照 護照 여권 पासपोर्ट"],
  ["id", "身分証 身份证 身份證 신분증 पहचान"],
  ["birth", "誕生 生年 出生 생년 출생 जन्म"],
  ["license", "免許 驾照 駕照 면허 लाइसेंस"],
  ["name", "名前 名称 名稱 名 이름 नाम"],
  ["pin", "पिन"],
  ["aadhaar", "आधार"],
  ["pan", "पैन"],
  ["date", "年月日 日付 日期 날짜 तारीख तिथि दिनांक"],
];
// Short words for a number that stand inside other words too, so each counts only by itself.
const ALONE = [
  String.raw`(?<!\p{sc=Han})番(?!\p{sc=Han})`,
  String.raw`(?<!\p{sc=Hangul})호(?!\p{sc=Hangul})`,
  String.raw`(?<!${DEVANAGARI})(?:नं|क्र)(?!${DEVANAGARI})`,
];
const ENGLISH = new Map(
  [...IN_ENGLISH, ["number", "番 호 नं क्र"] as const].flatMap(([english, words]) =>
    words.split(" ").map((word) => [word.normalize("NFKC"), english] as const),
  ),
);
// The longer first, so "नंबर" is no part of another. "Of" between two words, as "の" is, tells nothing.
const FOREIGN = new RegExp(
  [
    ...IN_ENGLISH.flatMap(([, words]) => words.normalize("NFKC").split(" ")).toSorted(
      (one, other) => other.length - one.length,
    ),
    ...ALONE,
  ].join("|"),
  "gu",
);
const OF = /(?<=^|[\s\p{sc=Latin}])(?:の|的|의|का|की|के)(?=$|[\s\p{sc=Latin}])/gu;

// The "の" that stands alone beside Latin letters, which a person may read as an "o".
const ROUND = /(?<=\p{sc=Latin})の(?=$|[\s\p{sc=Latin}])/gu;

// "No" and "number" as each script's languages write it, the other way round, as "年金No" needs.
const NUMBER = /(?<!\p{sc=Latin})(?:numbers?|num|no|id)\.?(?!\p{sc=Latin})/giu;
const NUMBER_IN: readonly (readonly [RegExp, string])[] = [
  [/[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]/u, "番号"],
  [/\p{sc=Han}/u, "号码"],
  [/\p{sc=Hangul}/u, "번호"],
  [/\p{sc=Devanagari}/u, "नंबर"],
];

/** `text` with its English word for a number in each language its other letters may be of. */
const numbered = (text: string): string[] =>
  text.search(NUMBER) === -1
    ? []
    : NUMBER_IN.filter(([script]) => script.test(text)).map(([, number]) =>
        text.replaceAll(NUMBER, ` ${number} `),
      );

/** `text` with a space where two scripts meet, and with its words of one kind in the other's. */
function apart(text: string): string[] {
  const spaced = text.replaceAll(BORDER, " ");
  const english = text
    .replaceAll(FOREIGN, (word) => ` ${ENGLISH.get(word) ?? word} `)
    .replaceAll(BORDER, " ")
    .replaceAll(OF, " ")
    .replaceAll(/\s+/g, " ")
    .trim();
  return [spaced, english, ...numbered(text)];
}

// A pile of marks takes NFKC a time that grows with its square, and holds an odd field anyway.
const PILE = /[\p{M}\uFF9E\uFF9F]{5}/u;

/**
 * Each way `text` may read, the way the page wrote it first: with each joiner as nothing and as a
 * space, and, where it holds letters of both kinds, with the two parted and in English.
 */
export function waysOf(text: string): readonly string[] {
  if (!MAY_DIFFER.test(text)) return [text];
  const plain = PILE.test(text) ? text : text.normalize("NFKC");
  const joined = [plain, plain.replaceAll(ENDING, "")]
    .filter((form) => form.search(JOINER) !== -1 || form !== plain)
    .flatMap((form) => WAYS.map((way) => joinedBy(form, way)));
  const ways = [...new Set(joined)];
  const mixed = (ways.length === 0 ? [plain] : ways)
    .filter((way) => LATIN.test(way))
    .flatMap((way) => [way, way.replaceAll(ROUND, "o")])
    .flatMap((way) => [way, ...apart(way)]);
  return [...new Set([text, ...ways, ...mixed])];
}

interface Worded {
  readonly name: string;
  readonly placeholder?: string;
  readonly groups?: readonly string[];
}

/** `field` in each way its words may read, with every way of a group's name as a group. */
export function waysOfField<Field extends Worded>(field: Field): readonly Field[] {
  const { name, placeholder, groups = [] } = field;
  const names = waysOf(name);
  const placeholders = placeholder === undefined ? [] : waysOf(placeholder);
  const around = groups.flatMap(waysOf);
  // The two are read as a pair, so where each may read more than one way, all of them stand around.
  if (names.length > 1 && placeholders.length > 1) around.push(...names, ...placeholders);
  const most = Math.max(names.length, placeholders.length);
  if (most === 1 && around.length === groups.length) return [field];
  return Array.from({ length: most }, (_, at) => {
    const held = placeholders[at] ?? placeholder;
    return {
      ...field,
      name: names[at] ?? name,
      ...(held === undefined ? {} : { placeholder: held }),
      groups: around,
    };
  });
}
