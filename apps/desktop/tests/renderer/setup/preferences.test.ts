import assert from "node:assert/strict";
import { test } from "node:test";
import { readOverFacts, readSetupFacts } from "../../../src/renderer/setup/preferences.ts";

const NOTHING = { place: "", notice: "", rightToWork: [], languages: [] };
const NONE = { roles: [], places: [], remote: false };
const form = (values: Readonly<Record<string, string>>) => (name: string) => values[name] ?? "";

void test("the step sends the facts it shows and no other, which the profile keeps", () => {
  const contact = {
    name: "Sample Person",
    email: "sample@person.example",
    place: "Cairo",
    links: ["https://sample.example"],
    rightToWork: ["Egypt: citizen"],
    languages: ["Arabic"],
  };
  assert.deepEqual(
    readSetupFacts(
      form({ place: "Berlin", rightToWork: "Egypt: citizen\nGermany: visa" }),
      contact,
    ),
    {
      input: {
        place: "Berlin",
        notice: "",
        rightToWork: ["Egypt: citizen", "Germany: visa"],
        languages: [],
        preferences: NONE,
      },
    },
  );
});

void test("the step sends what the person looks for, and says what is wrong with it", () => {
  const looks = { roles: "Support engineer", places: "Berlin", remote: "on", salaryLow: "50,000" };
  const name = "Sample Person";
  assert.deepEqual(readSetupFacts(form({ name, ...looks, currency: "EUR" }), undefined), {
    input: {
      name,
      ...NOTHING,
      preferences: {
        roles: ["Support engineer"],
        places: ["Berlin"],
        remote: true,
        salary: { low: 50_000, currency: "EUR", per: "year" },
      },
    },
  });
  assert.deepEqual(readSetupFacts(form(looks), undefined), {
    problems: { name: "required", currency: "currency" },
  });
  assert.deepEqual(readSetupFacts(form({ remote: "on" }), undefined), {
    problems: { name: "required" },
  });
});

void test("a person with no profile saves nothing when the step is empty, and needs a name otherwise", () => {
  assert.deepEqual(readSetupFacts(form({ place: " " }), undefined), { nothing: true });
  assert.deepEqual(readSetupFacts(form({ place: "Cairo" }), undefined), {
    problems: { name: "required" },
  });
  assert.deepEqual(readSetupFacts(form({ name: "Sample Person" }), undefined), {
    input: {
      name: "Sample Person",
      ...NOTHING,
      preferences: NONE,
    },
  });
});

void test("saving over a profile made elsewhere asks for the name when nothing is typed", () => {
  assert.deepEqual(readOverFacts(form({}), undefined), { problems: { name: "required" } });
  const typed = form({ name: "Sample Person", place: "Cairo" });
  assert.deepEqual(readOverFacts(typed, undefined), readSetupFacts(typed, undefined));
});
