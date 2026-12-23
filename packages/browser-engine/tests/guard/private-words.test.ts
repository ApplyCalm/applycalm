// The fields only the person fills, in every language that has a table (ARCHITECTURE §4.4). Each
// language's own words are tested in languages/.
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { test } from "node:test";
import {
  asksInTables,
  holdsADocument,
  isBrief,
  saysANumber,
  saysHow,
  saysOnlyAPart,
} from "../../src/guard/private-words.ts";
import { isSensitive } from "../../src/guard/sensitive.ts";

void test("a country's short name for its number counts in capitals, alone or among words that ask", () => {
  for (const name of ["DNI", "D.N.I.", "DNI/NIE", "Nº de DNI", "DNI (sin letra)", "NIR", "PAN"])
    assert.equal(asksInTables(name, true), true, name);
  for (const name of ["Pan", "pan", "Nip", "Peter Pan theatre", "RFC 2119 experience", ""])
    assert.equal(asksInTables(name, true), false, name);
});

void test("a sentence that holds such a name is read past its first words at no cost", () => {
  assert.equal(asksInTables("DNI ".repeat(40), true), false);
});

const field = (name: string, group: string) => ({ name, role: "textbox", groups: [group] });

void test("a number's name in one language counts beside a document's in another", () => {
  assert.equal(isSensitive(field("Nummer", "Passport")), true);
  assert.equal(isSensitive(field("Number", "Reisepass")), true);
  assert.equal(isSensitive(field("Número", "Passaporto")), true);
  assert.equal(isSensitive(field("Nummer", "Telefon")), false);
});

void test("a document's name alone is no question for its number", () => {
  assert.equal(holdsADocument("Haben Sie einen Reisepass?"), true);
  assert.equal(isSensitive({ name: "Haben Sie einen Reisepass?", role: "checkbox" }), false);
  assert.equal(saysANumber("Ihre Nummer"), true);
  assert.equal(saysANumber("Telefonnummer"), false);
});

void test("a private field's words count in the placeholder and in a group's name", () => {
  assert.equal(isSensitive({ name: "", placeholder: "Contraseña", role: "textbox" }), true);
  assert.equal(isSensitive({ name: "Jahr", role: "combobox", groups: ["Geburtsdatum"] }), true);
});

const area = (placeholder: string) =>
  isSensitive({ name: "", placeholder, role: "textbox", tag: "textarea" });

void test("a text area's placeholder names it only when it is short", () => {
  assert.equal(area("Numéro de passeport"), true);
  assert.equal(area("Parlez de vous, sans indiquer votre mot de passe ici."), false);
  assert.equal(isBrief("生年月日"), true);
  assert.equal(isBrief("自己紹介をご記入ください。生年月日は不要です。"), false);
});

void test("words that name a part of an answer, or how to answer, are told from a question", () => {
  for (const part of ["Monat", "Año", "JJ/MM/AAAA", "Gün", "年", "일", "Auswählen", "必須"])
    assert.equal(saysOnlyAPart(part), true, part);
  for (const asks of ["Vorname", "¿Cuándo puede empezar?", "志望動機"])
    assert.equal(saysOnlyAPart(asks), false, asks);
  assert.equal(saysHow("Bitte auswählen"), true);
  assert.equal(saysHow("Monat"), false);
});

void test("words of the page alone decide, so a page's own language says nothing here", () => {
  // The guard takes no `lang`, so a German field on a page that says it is English stays private.
  const english = "Please fill in the form below.";
  assert.equal(isSensitive({ name: "Geburtsdatum", role: "textbox", groups: [english] }), true);
  assert.equal(isSensitive({ name: "生年月日", role: "textbox", groups: [english] }), true);
});

void test("every table is read in little time", () => {
  const names = ["Phone number", "Wie haben Sie von uns erfahren?", "希望年収", "Cover letter"];
  const start = performance.now();
  for (let turn = 0; turn < 5000; turn += 1)
    for (const name of names) assert.equal(asksInTables(name, true), false);
  // 20,000 reads. One takes about 3 microseconds here.
  assert.ok(performance.now() - start < 1000);
});
