// Finds an IBAN or a card number in what the agent is about to put in a field, by its own checksum,
// so a field whose words say nothing of a bank takes none either (ARCHITECTURE §4.4). Only the
// person gives those numbers, whatever the form asks.
import { plainDigits } from "./fold.ts";

// Each country's IBAN length, after the IBAN registry of ISO 13616, and on the last line those of
// the countries that use the form without being in it.
const IBAN_LENGTHS = new Map(
  "NO15 BE16 DK18 FI18 FK18 FO18 GL18 NL18 SD18 MK19 SI19 AT20 BA20 EE20 KZ20 LT20 LU20 MN20 XK20 CH21 HR21 LI21 LV21 BG22 BH22 CR22 DE22 GB22 GE22 IE22 ME22 RS22 VA22 AE23 GI23 IL23 IQ23 OM23 SO23 TL23 AD24 CZ24 ES24 MD24 PK24 RO24 SA24 SE24 SK24 TN24 VG24 LY25 PT25 IS26 TR26 BI27 DJ27 FR27 GR27 IT27 MC27 MR27 SM27 AL28 AZ28 BY28 CY28 DO28 GT28 HU28 LB28 NI28 PL28 SV28 BR29 EG29 PS29 QA29 UA29 JO30 KW30 MU30 YE30 MT31 SC31 LC32 RU33 ST25 HN28 AO25 BF28 BJ28 CF27 CG27 CI28 CM27 CV25 DZ26 GA27 GQ27 GW25 IR26 KM27 MA28 MG27 ML28 MZ25 NE28 SN28 TD27 TG28"
    .split(" ")
    .map((entry): [string, number] => [entry.slice(0, 2), Number(entry.slice(2))]),
);
// The start of an IBAN, and all that may follow it in one. How much does is the country's to say.
// Only a Latin letter or a digit beside a number makes it part of a longer one, as Japanese writes
// no space around it.
const IBAN =
  /(?:(?<![\p{sc=Latin}\p{N}])|(?<=IBAN))([A-Z])([^\p{L}\p{N}]{0,3})([A-Z])([^\p{L}\p{N}]{0,3})(\d[^\p{L}\p{N}]{0,3}\d)(?=((?:[^\p{L}\p{N}]{0,3}[A-Z0-9]){1,60}))/gu;
const AFTER_IBAN = /^[\p{sc=Latin}\p{N}]/u;
// "At 20" starts a sentence as often as an IBAN, whose rest holds more digits than words do.
const FEWEST_DIGITS = 8;

// Card numbers as they are written: whole, in fours, or in the groups of a card with 15 or 14
// digits. More digits may follow a space, as an expiry date or the code on the back does, so each
// shape is tried at every group. Those of a link, of a phone and of a code's own letters are none.
const CARDS = [
  ...[14, 15, 16, 19].map((length) => String.raw`\d(?:~\d){${String(length - 1)}}`),
  String.raw`\d{13,19}`,
  String.raw`\d{4}(?:~\d{4}){3}`,
  String.raw`\d{4}(?:~\d{4}){3}~\d{3}`,
  String.raw`\d{4}~\d{6}~\d{4,5}`,
].map((shape) => {
  // An underscore joins the words of a link or a code, and stands between groups in a number.
  const joins = shape.includes("~") ? "" : "_";
  return new RegExp(
    String.raw`(?<![\p{sc=Latin}\p{N}+/=${joins}]|\p{sc=Latin}\p{Pd})(?=(${shape.replaceAll("~", String.raw`[^\p{L}\p{N}]{1,3}`)})(?![\p{sc=Latin}\p{N}${joins}]|\p{Pd}\p{sc=Latin}))`,
    "gu",
  );
});
// The first digits and the lengths of the networks' cards: Visa, Mastercard, American Express,
// Diners Club, Discover, JCB, UnionPay, RuPay, Mir, Troy and Maestro, whose shorter numbers are as
// long as a phone's.
const NETWORK =
  /^(?:4(?:\d{12}|\d{15}|\d{18})|5[1-5]\d{14}|2(?:22[1-9]|2[3-9]\d|[3-6]\d\d|7[01]\d|720)\d{12}|3[47]\d{13}|3(?:0[0-5]|[689]\d)\d{11}|6(?:011|4[4-9]\d|5\d\d)\d{12}|35(?:2[89]|[3-8]\d)\d{12}|62\d{14,17}|(?:60|81|82)\d{14}|220[0-4]\d{12}|9792\d{12}|(?:50(?:18|20|38)|5893|6304|67(?:59|6[1-3]))\d{12,15})$/;

/** Whether the IBAN `letters` leaves 1 over 97, with its first four characters read last. */
function rightIban(letters: string): boolean {
  let rest = 0;
  for (const char of letters.slice(4) + letters.slice(0, 4))
    for (const digit of String(Number.parseInt(char, 36))) rest = (rest * 10 + Number(digit)) % 97;
  return rest === 1;
}

/** Whether `text`, in capitals, holds an IBAN of its country's length with a right checksum. */
function holdsIban(text: string): boolean {
  return [...text.matchAll(IBAN)].some(([start, first, , second, apart, , rest = ""]) => {
    const length = IBAN_LENGTHS.get(`${first ?? ""}${second ?? ""}`);
    if (length === undefined) return false;
    const run = start + rest;
    let taken = 0;
    let letters = "";
    while (letters.length < length && taken < run.length) {
      const char = run[taken] ?? "";
      if (/[A-Z0-9]/.test(char)) letters += char;
      taken += 1;
    }
    if (apart !== "" && letters.replaceAll(/\D/g, "").length < FEWEST_DIGITS) return false;
    return letters.length === length && !AFTER_IBAN.test(run.slice(taken)) && rightIban(letters);
  });
}

/** Whether the digits pass the checksum of card numbers, Luhn's. */
function rightCard(digits: string): boolean {
  const sum = Array.from(digits)
    .toReversed()
    .reduce((total, digit, at) => {
      const value = Number(digit) * (at % 2 === 1 ? 2 : 1);
      return total + (value > 9 ? value - 9 : value);
    }, 0);
  return sum % 10 === 0;
}

const holdsCard = (text: string): boolean =>
  CARDS.some((card) =>
    [...text.matchAll(card)].some(([, written = ""]) => {
      const digits = written.replaceAll(/\D/g, "");
      return NETWORK.test(digits) && rightCard(digits);
    }),
  );

const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\p{Cf}]/gu;

/** Whether `text` holds an IBAN or a card number. */
export function holdsBankNumber(text: string): boolean {
  const plain = plainDigits(text.normalize("NFKC").replaceAll(INVISIBLE, ""));
  return holdsCard(plain) || holdsIban(plain.toUpperCase());
}
