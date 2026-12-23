import assert from "node:assert/strict";
import { test } from "node:test";
import { readPreferences } from "../../../src/renderer/setup/preferences.ts";

const form = (values: Readonly<Record<string, string>>) => (name: string) => values[name] ?? "";

void test("the step changes its own facts and keeps the rest of the profile's", () => {
  const contact = {
    name: "Sample Person",
    email: "sample@person.example",
    place: "Cairo",
    links: ["https://sample.example"],
    rightToWork: ["Egypt: citizen"],
    languages: ["Arabic"],
  };
  assert.deepEqual(
    readPreferences(
      form({ place: "Berlin", rightToWork: "Egypt: citizen\nGermany: visa" }),
      contact,
    ),
    {
      input: {
        name: "Sample Person",
        headline: "",
        email: "sample@person.example",
        phone: "",
        place: "Berlin",
        notice: "",
        links: ["https://sample.example"],
        rightToWork: ["Egypt: citizen", "Germany: visa"],
        languages: [],
      },
    },
  );
});

void test("a person with no profile saves nothing when the step is empty, and needs a name otherwise", () => {
  assert.deepEqual(readPreferences(form({ place: " " }), undefined), { nothing: true });
  assert.deepEqual(readPreferences(form({ place: "Cairo" }), undefined), {
    problems: { name: "required" },
  });
});
