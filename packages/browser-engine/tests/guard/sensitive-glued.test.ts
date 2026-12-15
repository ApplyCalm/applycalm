// Names glued to a sign, a list's number or another name, a possessive before a number, the
// numero sign, and Arabic's "and", "with" and "your" on a short name, as the owner chose to read
// them for Question 97 (ARCHITECTURE §4.4). Made-up labels only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type FieldWords,
  isNumberName,
  isShortName,
  isSensitive,
} from "../../src/guard/sensitive.ts";

const named = (name: string, more: Partial<FieldWords> = {}): FieldWords => ({ name, ...more });

/** The names of the fields of `fields` the guard leaves to the agent. */
const agents = (fields: readonly FieldWords[]) =>
  fields.filter((field) => !isSensitive(field)).map((field) => field.name);

/** The names of the fields of `fields` the guard keeps for the person. */
const persons = (fields: readonly FieldWords[]) =>
  fields.filter((field) => isSensitive(field)).map((field) => field.name);

void test("a number's name after a run of dots, a list's number or before another name, under a document's group, is the person's", () => {
  assert.deepEqual(
    agents([
      named("No...", { groups: ["Card details"] }),
      named("No\u2026", { groups: ["Passport details"] }),
      named("1.No.", { groups: ["Passport details"] }),
      named("1.#", { groups: ["Passport details"] }),
      named("2) Number", { groups: ["Card details"] }),
      named("No./Issue date", { groups: ["Passport details"] }),
      named("Number / Expiry", { groups: ["Card"] }),
    ]),
    [],
  );
});

void test("an account's number glued to A/C, and a possessive before a number, are the person's", () => {
  assert.deepEqual(
    agents([
      named("Your A/C/No."),
      named("Your A/C/#"),
      named("A/C.No"),
      named("Your card's No."),
      named("Your card\u2019s number"),
      named("Your passport's No."),
      named("No.", { groups: ["Your card's details"] }),
      named("Number", { groups: ["Your passport's details"] }),
    ]),
    [],
  );
});

void test("\u2116 reads as a number's name, alone under a document's group and after one", () => {
  assert.deepEqual(
    agents([
      named("\u2116", { groups: ["Passport details"] }),
      named("\u2116", { groups: ["Card details"] }),
      named("Passport \u2116"),
    ]),
    [],
  );
  assert.equal(isNumberName("\u2116"), true);
});

void test("Arabic's and, so, with, for and your on a short name leave its name, under its group and alone", () => {
  assert.deepEqual(
    agents([
      named("تاريخك", { groups: ["الميلاد"] }),
      named("وتاريخ", { groups: ["الميلاد"] }),
      named("رقمك", { groups: ["جواز السفر"] }),
      named("رقمك", { groups: ["تفاصيل البطاقة"] }),
      named("رقمه", { groups: ["جواز السفر"] }),
      named("والرقم", { groups: ["تفاصيل جواز السفر"] }),
      named("ورقم", { groups: ["Passport details"] }),
      named("بالبنك"),
      named("للبنك"),
    ]),
    [],
  );
  assert.equal(isShortName("تاريخك"), true);
  assert.equal(isNumberName("ورقمه"), true);
});

void test("the same words beside a thing that is no person's stay the agent's", () => {
  const names = [
    named("1. Start date", { groups: ["Availability"] }),
    named("No./Extension", { groups: ["Phone"] }),
    named("Your company's name"),
    named("Your team's size"),
    named("رقمه", { groups: ["الهاتف"] }),
    named("وتاريخ", { groups: ["البدء"] }),
    named("بالتاريخ", { groups: ["الالتحاق"] }),
    named("\u2116", { groups: ["Phone"] }),
  ];
  assert.deepEqual(persons(names), []);
});
