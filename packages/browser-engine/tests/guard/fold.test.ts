// The text the language tables read, with one form of each letter (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { test } from "node:test";
import { fold, foldedWords, numberSigns, plainDigits } from "../../src/guard/fold.ts";
import { cpuMs } from "./speed.ts";

void test("case, accents and letters a keyboard may lack read as one form", () => {
  assert.equal(foldedWords("GEBURTSDATUM"), "geburtsdatum");
  assert.equal(foldedWords("Führerschein"), foldedWords("Fuhrerschein"));
  assert.equal(foldedWords("Straße"), "strasse");
  assert.equal(foldedWords("DOĞUM TARİHİ"), "dogum tarihi");
  assert.equal(foldedWords("Đăng ký"), "dang ky");
  assert.equal(foldedWords("ΓΕΝΝΗΣΗΣ"), foldedWords("γέννησης"));
  assert.equal(foldedWords("Fødselsår"), "fodselsar");
});

void test("the forms of a letter that Persian, Urdu and Arabic keyboards write read as one", () => {
  assert.equal(foldedWords("کد ملی"), foldedWords("كد ملي"));
  assert.equal(foldedWords("پتہ"), foldedWords("پته"));
});

void test("the vowel signs of India's scripts and of Thai stay, as they tell words apart", () => {
  assert.notEqual(foldedWords("दिन"), foldedWords("दन"));
  assert.notEqual(foldedWords("ปี"), foldedWords("ปา"));
});

void test("marks no reader sees are left out", () => {
  const hidden = String.fromCodePoint(0x200b);
  assert.equal(foldedWords(`pass${hidden}wort`), "passwort");
});

void test("digits of every script read as 0 to 9", () => {
  assert.equal(plainDigits("۱۴۰۲"), "1402");
  assert.equal(plainDigits("٢٠٢٦"), "2026");
  assert.equal(plainDigits("१९९०"), "1990");
  assert.equal(plainDigits("১৯৯০"), "1990");
  assert.equal(plainDigits("๒๕๓๓"), "2533");
  assert.equal(plainDigits("１２３"), "123");
  assert.equal(plainDigits("room 12"), "room 12");
});

void test("the signs for a number read as a word for one", () => {
  for (const sign of ["Nº", "N°", "N.º", "№", "n °"])
    assert.equal(numberSigns(sign).trim(), "nr", sign);
  assert.equal(numberSigns("Canº"), "Canº");
});

const read = (text: string) => numberSigns(text).replaceAll(/\s+/g, " ").trim();

void test("a short word for a number reads as one where a number's name follows or ends the text", () => {
  assert.equal(read("No. de cuenta"), "nr de cuenta");
  assert.equal(read("No de compte"), "nr de compte");
  assert.equal(read("No. KTP"), "nr KTP");
  assert.equal(read("N. del conto"), "nr del conto");
  assert.equal(read("N. passaporto"), "nr passaporto");
  assert.equal(read("Pasaporte No."), "Pasaporte nr");
  assert.equal(read("# de cuenta"), "nr de cuenta");
  assert.equal(read("Cuenta #"), "Cuenta nr");
});

void test("no as an answer, a name's first letter and a dotted short name keep their form", () => {
  for (const text of ["No", "No.", "No pasaporte", "No. No tengo", "C.N.P.", "N.I.E.", "C#", "#1"])
    assert.equal(numberSigns(text), text, text);
});

void test("a word is read with the marks inside it and without them", () => {
  assert.equal(fold("C.P.F.").spaced, " c p f \n cpf ");
  assert.equal(fold("Geburts-Datum").spaced, " geburts datum \n geburtsdatum ");
  assert.equal(fold("Vorname").spaced, " vorname ");
  assert.equal(fold("생년 월일").squashed, fold("생년월일").squashed);
});

void test("a pile of marks on one letter takes no longer to read than other text", () => {
  const pile = `a${"\u0301\u0327".repeat(20_000)}`;
  const start = cpuMs();
  assert.equal(foldedWords(pile), "a");
  const spent = cpuMs() - start;
  assert.ok(spent < 250, `${spent.toFixed(1)} ms of CPU`);
});
