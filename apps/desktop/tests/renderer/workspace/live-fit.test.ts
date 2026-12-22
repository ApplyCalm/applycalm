// The language the live fit card opens with (ARCHITECTURE §12.5).
import assert from "node:assert/strict";
import { test } from "node:test";
import { fitCard } from "../../../src/renderer/workspace/live-fit.ts";
import { at, view } from "./fill-view.ts";

// Made-up data only (AGENTS.md, rule 8).
const CV = { id: "4", name: "دعم", language: "ar", title: "مهندسة دعم" };
const cardIn = (language: string | null, cv = CV) => {
  const proposed = { kind: "fit" as const, cv: 4, reasons: ["It leads with maps"], at: at(24) };
  const card = fitCard(proposed, { ...view([]), language, cvs: [cv] }, false);
  return card.kind === "fit" ? card.language : undefined;
};

void test("the fit card opens with the job's language", () => {
  assert.equal(cardIn("de"), "de");
});

void test("a job an earlier build recorded opens with its CV's language, or English where that is no code", () => {
  assert.equal(cardIn(null), "ar");
  assert.equal(cardIn(null, { ...CV, language: "Plain English" }), "en");
});
