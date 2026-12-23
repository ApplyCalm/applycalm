// Which CV file the fill turn is told to attach (ARCHITECTURE §7, step 3).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { fillTurn } from "../../src/tools/job-task.ts";

// Made-up data only (AGENTS.md, rule 8).
const JOB = {
  company: "Kestrel Maps",
  role: "Frontend Engineer, Maps",
  description: "We draw maps.",
  language: "en",
};
const FORM = "https://apply.workable.example/kestrel-maps/j/frontend-maps";
const NOTHING = { messages: [], newMessages: [], appLanguage: "en" as const, pictures: [] };

void test("the fill task names ApplyCalm's own files beside the person's CV, for a form that refuses its type", () => {
  const otherCvs = ["resume.pdf", "resume.docx"];
  const cv = "original/Rana Example CV.docx";
  const { task, prompt } = fillTurn({
    job: JOB,
    form: FORM,
    cv,
    otherCvs,
    answers: [],
    ...NOTHING,
  });
  const Files = Schema.Struct({ cv: Schema.String, otherCvs: Schema.Array(Schema.String) });
  const read = Schema.decodeUnknownSync(Schema.fromJsonString(Files));
  assert.deepEqual(read(task.slice(task.lastIndexOf("\n") + 1)), { cv, otherCvs });
  assert.match(prompt, /\/accept line under that field/);
  assert.match(prompt, /attach the first file under otherCvs whose type it takes instead/);
});
