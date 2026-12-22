import assert from "node:assert/strict";
import { test } from "node:test";
import { cvSkills } from "../src/cv-skills.ts";

// Made-up data only (AGENTS.md, rule 8).
const SHOWN = [{ skills: ["TypeScript", "WebGL"] }, { skills: ["WebGL", "SQL"] }, { skills: [] }];

void test("a CV prints its entries' skills, each once, in the CV's order", () => {
  assert.deepEqual(cvSkills([], SHOWN), ["TypeScript", "WebGL", "SQL"]);
});

void test("the skills the person ordered print first, and one no entry names prints nothing", () => {
  assert.deepEqual(cvSkills(["SQL", "Welding", "WebGL"], SHOWN), ["SQL", "WebGL", "TypeScript"]);
});
