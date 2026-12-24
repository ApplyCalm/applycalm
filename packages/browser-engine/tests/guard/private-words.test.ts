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
} from "../../src/guard/private-words.ts";
import { isSensitive } from "../../src/guard/sensitive.ts";

void test("a country's short name for its number counts in capitals, alone or among words that ask", () => {
  for (const name of ["DNI", "D.N.I.", "DNI/NIE", "Nº de DNI", "DNI (sin letra)", "NIR", "PAN"])
    assert.equal(asksInTables(name, true), true, name);
  for (const name of ["Pan", "pan", "Nip", "Peter Pan theatre", "RFC 2119 experience", ""])
    assert.equal(asksInTables(name, true), false, name);
});

void test("a country's short name beside English's word for a number asks for it", () => {
  for (const name of ["NID", "DNI", "NIF", "NIK", "RUT"])
    for (const number of ["No", "no", "Number", "number", "Num", "ID"])
      assert.equal(isSensitive({ name: `${name} ${number}` }), true, `${name} ${number}`);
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

void test("words of the page alone decide, so a page's own language says nothing here", () => {
  // The guard takes no `lang`, so a German field on a page that says it is English stays private.
  const english = "Please fill in the form below.";
  assert.equal(isSensitive({ name: "Geburtsdatum", role: "textbox", groups: [english] }), true);
  assert.equal(isSensitive({ name: "生年月日", role: "textbox", groups: [english] }), true);
});

void test("every table is read in little time", () => {
  const names = ["Phone number", "Wie haben Sie von uns erfahren?", "希望年収", "Cover letter"];
  // A busy computer slows some rounds and never all of them, so the quickest one tells.
  let quickest = Number.POSITIVE_INFINITY;
  for (let round = 0; round < 100; round += 1) {
    const start = performance.now();
    for (let turn = 0; turn < 50; turn += 1)
      for (const name of names) assert.equal(asksInTables(name, true), false);
    quickest = Math.min(quickest, performance.now() - start);
  }
  // 200 reads at 50 microseconds each. One takes about 3 here.
  assert.ok(quickest < 10, `200 reads took ${quickest} ms`);
});
