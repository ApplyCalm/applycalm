import assert from "node:assert/strict";
import { test } from "node:test";
import { holdsBankNumber } from "../../src/guard/bank-number.ts";
import { fewestMs, shown, speedTest, within } from "./speed.ts";

// Example numbers of the IBAN standard and of card networks' test pages, which name no account.
void test("an IBAN with a right checksum is found, in any script's digits and with spaces", () => {
  for (const text of [
    "DE89370400440532013000",
    "DE89 3704 0044 0532 0130 00",
    "GB29 NWBK 6016 1331 9268 19",
    "gb29nwbk60161331926819",
    "FR14-2004-1010-0505-0001-3M02-606",
    "My account is SA03 8000 0000 6080 1016 7519, thank you",
    "SA٠٣٨٠٠٠٠٠٠٠٦٠٨٠١٠١٦٧٥١٩",
    "ＤＥ８９３７０４００４４０５３２０１３０００",
    "NO9386011117947",
  ])
    assert.equal(holdsBankNumber(text), true, text);
});

void test("a card number with a right checksum is found, whole or in the groups a card shows", () => {
  for (const text of [
    "4111111111111111",
    "4111 1111 1111 1111",
    "5555-5555-5555-4444",
    "2223003122003222",
    "3782 822463 10005",
    "378282246310005",
    "3056 930902 5904",
    "6011111111111117",
    "3530111333300000",
    "٤١١١ ١١١١ ١١١١ ١١١١",
    "Card: 4111 1111 1111 1111.",
  ])
    assert.equal(holdsBankNumber(text), true, text);
});

void test("a card number is found with more digits around it, and with other marks between its groups", () => {
  for (const text of [
    "4111 1111 1111 1111 12/28",
    "4111 1111 1111 1111 123",
    "4111111111111111 123",
    "4111-1111-1111-1111-123",
    "3782 822463 10005 1234",
    "12/28 4111 1111 1111 1111",
    "123 4111 1111 1111 1111",
    "4111.1111.1111.1111",
    "4111 1111-1111 1111",
    "4111  1111  1111  1111",
    "4111 - 1111 - 1111 - 1111",
    "4111 1111\n1111 1111",
    "4000 0000 0000 0000 006", // Nineteen digits, with the last three apart.
  ])
    assert.equal(holdsBankNumber(text), true, text);
});

void test("an IBAN is found with other marks between its groups and more words after it", () => {
  for (const text of [
    "DE89.3704.0044.0532.0130.00",
    "DE89  3704  0044  0532  0130  00",
    "DE89 3704 0044\n0532 0130 00",
    "DE89 3704 0044 0532 0130 00 COBADEFFXXX",
  ])
    assert.equal(holdsBankNumber(text), true, text);
});

void test("a number with a wrong checksum, length or first digits is none", () => {
  for (const text of [
    "DE88370400440532013000",
    "DE8937040044053201300",
    "XX89370400440532013000",
    "4111111111111112",
    "411111111111111",
    "0000 0002 1825 0097", // An ORCID.
    "9999999999999995",
  ])
    assert.equal(holdsBankNumber(text), false, text);
});

void test("phones, salaries, dates, addresses and codes of a person's own work are none", () => {
  for (const text of [
    "+34 600 123 456",
    "+4915112345678",
    "00966 50 123 4567",
    "+4111111111111111",
    "45000 - 50000 EUR",
    "40000 50000 60000 70000",
    "2019-2023, 2015-2019",
    "4111 Lane Street, 11111 Orchard",
    "https://orchard.example/in/4111111111111111",
    "https://orchard.example/?id=4111111111111111",
    "commit4111111111111111",
    "NP2024 Senior engineer at Orchard Lane",
    "",
  ])
    assert.equal(holdsBankNumber(text), false, text);
});

const CARD = "4111 1111 1111 1111";
const IBAN = "DE89 3704 0044 0532 0130 00";
// A word of each script whose languages write no space before a number, or join words to it.
const BESIDE =
  "カード番号は です ー 番号 卡号 是 號碼 카드번호는 입니다 เลขบัตร ครับ رقم الحساب والاسم כרטיס счёт номер कार्ड".split(
    " ",
  );

void test("a letter of another script beside a number hides none", () => {
  for (const word of BESIDE)
    for (const number of [CARD, IBAN, CARD.replaceAll(" ", ""), IBAN.replaceAll(" ", "")])
      for (const text of [`${word}${number}`, `${number}${word}`, `${word}${number}${word}`])
        assert.equal(holdsBankNumber(text), true, text);
  assert.equal(holdsBankNumber("IBANDE89370400440532013000"), true);
});

const SEPARATORS = [
  " ",
  "  ",
  "-",
  ".",
  "/",
  "_",
  " - ",
  "\n",
  "\t",
  "\u00A0",
  "\u3000",
  "・",
  "、",
  "–",
];

void test("a separator at any place of an IBAN hides none", () => {
  const whole = IBAN.replaceAll(" ", "");
  for (const separator of SEPARATORS) {
    for (let at = 1; at < whole.length; at += 1) {
      const text = whole.slice(0, at) + separator + whole.slice(at);
      assert.equal(holdsBankNumber(text), true, text);
    }
    assert.equal(holdsBankNumber(Array.from(whole).join(separator)), true, separator);
    assert.equal(holdsBankNumber(IBAN.replaceAll(" ", separator)), true, separator);
  }
});

void test("a separator between a card's groups, or between all its digits, hides none", () => {
  for (const separator of SEPARATORS)
    for (const text of [
      CARD.replaceAll(" ", separator),
      Array.from(CARD.replaceAll(" ", "")).join(separator),
      Array.from(`${CARD.replaceAll(" ", "")}123`).join(separator),
    ])
      assert.equal(holdsBankNumber(text), true, text);
});

void test("a word that is a country's code before two digits starts no IBAN in a sentence", () => {
  for (const text of [
    "At 20 I led a team of 12 people in Berlin and Munich.",
    "It is 26 years since I started, be 16 or more of them in teaching.",
    "I work at 30 Orchard Lane, or in Dublin; no 15 is my flat.",
  ])
    assert.equal(holdsBankNumber(text), false, text);
});

/** An IBAN of `country` with `length` characters, all digits after its code, and a right checksum. */
function ibanOf(country: string, length: number): string {
  const body = "1".repeat(length - 4);
  const digits = Array.from(`${body}${country}00`, (char) => Number.parseInt(char, 36)).join("");
  const check = 98n - (BigInt(digits) % 97n);
  return `${country}${String(check).padStart(2, "0")}${body}`;
}

void test("an IBAN of every country that has one is found at its own length alone", () => {
  // ST and HN joined the registry last. The rest of these use the form without being in it.
  for (const entry of "ST25 HN28 AO25 BF28 BJ28 CF27 CG27 CI28 CM27 CV25 DZ26 GA27 GQ27 GW25 IR26 KM27 MA28 MG27 ML28 MZ25 NE28 SN28 TD27 TG28".split(
    " ",
  )) {
    const [country, length] = [entry.slice(0, 2), Number(entry.slice(2))];
    assert.equal(holdsBankNumber(ibanOf(country, length)), true, entry);
    assert.equal(holdsBankNumber(ibanOf(country, length + 1)), false, entry);
  }
  assert.equal(holdsBankNumber("ST23000200000289355710148"), true);
  assert.equal(holdsBankNumber("HN54PISA00000000000000123124"), true);
});

/** A number of `length` digits that starts with `start`, is zeros after it and passes Luhn's check. */
function cardOf(start: string, length: number): string {
  const body = start.padEnd(length - 1, "0");
  const sum = Array.from(body)
    .toReversed()
    .map((digit, at) => Number(digit) * (at % 2 === 0 ? 2 : 1))
    .reduce((total, value) => total + (value > 9 ? value - 9 : value), 0);
  return body + String((10 - (sum % 10)) % 10);
}

const starts = (list: string) => list.split(" ").filter((start) => start !== "");

void test("each network's first and last numbers are found, and those just outside are not", () => {
  const networks: readonly (readonly [string, number, string, string])[] = [
    ["Visa", 13, "40 49", ""],
    ["Visa", 16, "40 49", ""],
    ["Visa", 19, "40 49", ""],
    ["Mastercard", 16, "51 55 2221 2229 2230 2299 2300 2699 2700 2719 2720", "50 56 2220 2721"],
    ["American Express", 15, "34 37", "33 35 38"],
    ["Diners Club", 14, "300 305 36 38 39", "306 37"],
    ["Discover", 16, "6011 644 649 65", "643 66"],
    ["JCB", 16, "3528 3529 3530 3589", "3527 3590"],
    ["UnionPay", 16, "62", "63"],
    ["RuPay", 16, "60 81 82", "61 83"],
    ["Mir", 16, "2200 2204", "2205"],
    ["Troy", 16, "9792", "9791 9793"],
    ["Maestro", 16, "5018 5020 5038 5893 6304 6759 6761 6762 6763", "5019 5021 6305 6758 6764"],
    ["Maestro", 19, "5018 5020 5038 5893 6304 6759 6761 6762 6763", "5019 5021 6305 6758 6764"],
    // Maestro's shorter numbers are as long as a phone's and an order's, so they count for none.
    ["Maestro", 12, "", "5018 5020 5038 5893 6304 6759 6761 6762 6763"],
    ["Maestro", 15, "", "5018 5020 5038 5893 6304 6759 6761 6762 6763"],
  ];
  for (const [network, length, inside, outside] of networks) {
    for (const start of starts(inside))
      assert.equal(holdsBankNumber(cardOf(start, length)), true, `${network} ${start}`);
    for (const start of starts(outside))
      assert.equal(holdsBankNumber(cardOf(start, length)), false, `${network}, not ${start}`);
  }
});

/** The CPU milliseconds it takes to look for a bank's number in `text`. */
const lookMs = (text: string) => fewestMs(() => holdsBankNumber(text), shown(text));
const LONG_PARTS = ["4", "4111 ", "4111 - ", "GB29", "GB29 - ", "GB", " ", "\t", "\u00AD", "-1"];

speedTest("a bank's number is looked for in time that grows with the length alone", 40, () => {
  for (const part of LONG_PARTS) {
    const [short, long] = [5_000, 20_000].map((size) => part.repeat(size / part.length));
    within(lookMs(`${long}!`), 4 * lookMs(`${short}!`), 20, shown(long));
  }
});
