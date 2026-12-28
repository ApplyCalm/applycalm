// The steps of a CV built with the agent (ARCHITECTURE §7, step 1). Made-up data only (AGENTS.md,
// rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type BuildDraft,
  givenBy,
  newDraft,
  skippedAll,
  stepIn,
  withAnswer,
  withoutPart,
  withPart,
} from "../../src/main/cv-build-draft.ts";
import { PARTS_MAX } from "../../src/shared/cv-build.ts";

const WORDS = {
  answers: "Your answers",
  questionOf: ({ about, question }: { about: string; question?: string }) => question ?? about,
};
const page = (
  path: string,
  text = "Support engineer at Orchard Lane",
  host = "people.example.com",
) => ({
  address: `https://${host}${path}`,
  title: `Rana ${path}`,
  text,
  cut: false,
});
const reads = (...pages: readonly ReturnType<typeof page>[]) => {
  let draft: BuildDraft | undefined = newDraft("page", null);
  for (const one of pages) draft = draft && withPart(draft, one);
  assert.ok(draft);
  return draft;
};

void test("the same page read again takes the place of the one before, up to the most of them", () => {
  const twice = reads(page("/a", "old"), page("/b"), page("/a", "new"));
  assert.deepEqual(
    twice.parts.map(({ address, text }) => [new URL(address).pathname, text]),
    [
      ["/b", "Support engineer at Orchard Lane"],
      ["/a", "new"],
    ],
  );
  const full = reads(...Array.from({ length: PARTS_MAX }, (_, at) => page(`/${String(at)}`)));
  assert.equal(withPart(full, page("/more")), undefined);
  assert.ok(withPart(full, page("/0", "again")), "a page it has takes no more room");
});

void test("the parts go to the import by their site, and a part taken out goes nowhere", () => {
  const draft = reads(page("/a", "one"), page("/x", "site", "rana.example"), page("/b", "two"));
  assert.deepEqual(givenBy(draft, WORDS), {
    kind: "page",
    name: "people.example.com",
    texts: [
      { name: "people.example.com", text: "Rana /a\none\n\nRana /b\ntwo" },
      { name: "rana.example", text: "Rana /x\nsite" },
    ],
  });
  const [first] = draft.parts;
  const left = givenBy(withoutPart(draft, first?.id ?? ""), WORDS);
  assert.ok(left?.kind === "page");
  assert.deepEqual(
    left.texts.map(({ text }) => text),
    ["Rana /x\nsite", "Rana /b\ntwo"],
  );
  assert.equal(givenBy(withoutPart(reads(page("/a")), "1"), WORDS), undefined);
});

void test("the questions come one at a time, and a changed answer leads back to the list", () => {
  let draft = newDraft("nothing", null);
  assert.equal(draft.asks.length, 4);
  for (const [at, answer] of ["Rana", null, "Maps", null].entries()) {
    assert.deepEqual(stepIn(draft).kind, "question");
    draft = withAnswer(draft, at, answer);
  }
  assert.equal(stepIn(draft).kind, "answers");
  const back = { ...draft, at: 2 };
  assert.equal(stepIn(withAnswer(back, 2, "Physics")).kind, "answers");
  assert.deepEqual(givenBy(withAnswer(back, 2, "Physics"), WORDS), {
    kind: "answers",
    name: "Your answers",
    answers: [
      { question: "contact", answer: "Rana" },
      { question: "study", answer: "Physics" },
    ],
    joins: null,
  });
});

void test("an answer to a question that is not reached yet changes nothing", () => {
  const draft = newDraft("nothing", null);
  assert.equal(withAnswer(draft, 3, "Go"), draft);
  assert.equal(withAnswer(draft, 9, "Go"), draft);
});

void test("a CV with every question skipped gives the agent nothing", () => {
  let draft = newDraft("nothing", null);
  for (const at of [0, 1, 2, 3]) draft = withAnswer(draft, at, null);
  assert.ok(skippedAll(draft));
  assert.equal(givenBy(draft, WORDS), undefined);
});
