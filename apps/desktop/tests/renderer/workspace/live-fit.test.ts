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

void test("the fit card never takes the CV's language for the posting's", () => {
  assert.equal(cardIn(null), "en");
});

void test("the fit card marks a proposed CV the person removed", () => {
  const proposed = { kind: "fit" as const, cv: 4, reasons: ["It leads with maps"], at: at(24) };
  const card = fitCard(proposed, { ...view([]), cvs: [{ ...CV, removed: true }] }, false);
  assert.ok(card.kind === "fit");
  assert.deepEqual(card.cvs, [
    { id: "4", name: "دعم", language: "ar", headline: "مهندسة دعم", removed: true },
  ]);
});
