import assert from "node:assert/strict";
import { test } from "node:test";
import { readSetupFacts } from "../../../src/renderer/setup/preferences.ts";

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
      },
    },
  );
});

void test("a person with no profile saves nothing when the step is empty, and needs a name otherwise", () => {
  assert.deepEqual(readSetupFacts(form({ place: " " }), undefined), { nothing: true });
  assert.deepEqual(readSetupFacts(form({ place: "Cairo" }), undefined), {
    problems: { name: "required" },
  });
  assert.deepEqual(readSetupFacts(form({ name: "Sample Person" }), undefined), {
    input: { name: "Sample Person", place: "", notice: "", rightToWork: [], languages: [] },
  });
});
