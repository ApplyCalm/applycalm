// The text a CV is built from in one plain form, so its words and those of the agent compare whatever
// digits, dashes and letter forms either writes (ARCHITECTURE §7, step 1).
const ZEROS = ["٠", "۰", "०"].map((zero) => zero.codePointAt(0) ?? 0);

/** A digit of another script as 0 to 9, as a proposal writes its dates. */
function plainDigit(digit: string): string {
  const code = digit.codePointAt(0) ?? 0;
  const zero = ZEROS.find((from) => code >= from && code < from + 10);
  return zero === undefined ? digit : String(code - zero);
}

export const plain = (text: string): string =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll(/\p{M}|\p{Bidi_Control}|ـ/gu, "")
    .replaceAll(/\p{Nd}/gu, plainDigit)
    .replaceAll(/[أإآٱ]/gu, "ا")
    .replaceAll(/[‐-―−]/gu, "-")
    .replaceAll(/[‘’ʼ]/gu, "'")
    .replaceAll("٬", ",")
    .replaceAll("٫", ".")
    .replaceAll("٪", "%");

const isLetter = (char: string): boolean => /\p{L}/u.test(char);
/** Arabic writes "and", "in" and a unit onto a word or a number, so those bound one as a space does. */
const isArabic = (char: string): boolean => /\p{sc=Arabic}/u.test(char);

/** Every place `sought` stands in `words`, with the text on each side of it. */
export function placesOf(words: string, sought: string) {
  const places: { readonly before: string; readonly after: string }[] = [];
  if (sought === "") return places;
  for (let at = words.indexOf(sought); at >= 0; at = words.indexOf(sought, at + 1))
    places.push({ before: words.slice(0, at), after: words.slice(at + sought.length) });
  return places;
}

/** Whether `token` stands in `words` whole, with the marks that change what it means. */
export function standsWhole(words: string, token: string): boolean {
  const first = token.charAt(0);
  const [startsNumber, endsNumber] = [/^\d/, /\d$/].map((digit) => digit.test(token));
  return placesOf(words, token).some(({ before, after }) => {
    const [previous, next] = [before.at(-1) ?? "", after.charAt(0)];
    const joined =
      /[\p{L}\p{N}+#\p{Sc}]/u.test(previous) && !(isArabic(previous) && !isLetter(first));
    if (joined || (startsNumber && /\d[.,]$/.test(before))) return false;
    const goesOn = /[\p{L}\p{N}+#%]/u.test(next) && !(isArabic(next) && !isArabic(first));
    return !goesOn && !(endsNumber && /^[.,]\d/.test(after));
  });
}

/** Whether `email` stands in `words` as a whole address. */
export const saysEmail = (words: string, email: string): boolean =>
  placesOf(words, plain(email.trim())).some(
    ({ before, after }) =>
      !/[\p{L}\p{N}._%+@-]$/u.test(before) && !/^(?:[\p{L}\p{N}_%+@-]|\.[\p{L}\p{N}])/u.test(after),
  );

const digitsOf = (number: string): string => number.replaceAll(/\D/g, "");
/** The fewest digits of a number that stands alone. A shorter part is the code of an area. */
const WHOLE_NUMBER = 7;
/** The same for one with its country's code, which can be as long as 7 with an area's alone. */
const WHOLE_ABROAD = 9;

/** Whether `text` has the digits of a whole number. */
function isLong(text: string): boolean {
  const abroad = /^(?:\+|00)(?=\d)/.exec(text.trim());
  if (abroad === null) return digitsOf(text).length >= WHOLE_NUMBER;
  return digitsOf(text.slice(abroad[0].length)).length >= WHOLE_ABROAD;
}

/**
 * `parts` put together into whole numbers. A part too short to be one goes with the next, as the code
 * of an area does, and after the last number with that, as an extension does.
 */
function wholeOnes(parts: readonly string[], isWhole: (text: string) => boolean): string[] {
  const whole: string[] = [];
  let short = "";
  for (const part of parts) {
    short += short === "" ? part : `/${part}`;
    if (!isWhole(short) && !isWhole(part)) continue;
    whole.push(short);
    short = "";
  }
  if (short === "") return whole;
  return [...whole.slice(0, -1), [...whole.slice(-1), short].join("/")];
}

/**
 * The phone numbers of `run`, where a / can stand in one number or between two. One with a space on
 * each side of it parts them first, wherever what stands before it is as long as a number.
 */
function numbersIn(run: string): string[] {
  const alone = (text: string) => !text.includes("/") && isLong(text);
  return wholeOnes(run.split(/ +\/ +/), isLong)
    .flatMap((side) => wholeOnes(side.split("/"), alone))
    .map(digitsOf);
}

/** Whether `words` write that phone number, however either parts its digits. */
export const saysPhone = (words: string, phone: string): boolean =>
  [...words.matchAll(/\+?\d[\d ()./-]*\d/g)].some(([run]) =>
    numbersIn(run).includes(digitsOf(plain(phone))),
  );
