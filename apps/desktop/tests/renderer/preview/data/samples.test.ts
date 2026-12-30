// The preview's made-up pages agree with one another, and a CV's own links open that CV.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import en from "../../../../locales/en/app.json" with { type: "json" };
import { previewCvsView, previewCvToEdit } from "../../../../src/renderer/preview/data/cvs-view.ts";
import { REVIEW } from "../../../../src/renderer/preview/data/import.ts";
import { kestrelFill } from "../../../../src/renderer/preview/data/kestrel-fill.ts";
import { PROFILE } from "../../../../src/renderer/preview/data/profile.ts";

const i18n = createInstance();
await i18n.init({ lng: "en", resources: { en: { app: en } }, ns: ["app"], defaultNS: "app" });
const wordsIn = () => i18n.getFixedT("en");

void test("the unused CV opens and is edited by its own id, as its row and Edit name it", () => {
  const { cvs, open } = previewCvsView("unused", wordsIn);
  assert.equal(open?.lastUsed, undefined);
  const id = open?.id;
  assert.ok(cvs.some((cv) => cv.id === id));
  assert.equal(previewCvsView(id, wordsIn).open?.name, open?.name);
  assert.equal(previewCvToEdit(id, wordsIn)?.name, open?.name);
  assert.equal(previewCvToEdit("unused", wordsIn)?.id, id);
});

void test("a CV the preview does not have opens the one used last, and has no form", () => {
  const { open } = previewCvsView("missing", wordsIn);
  assert.equal(open?.id, previewCvsView(undefined, wordsIn).open?.id);
  assert.notEqual(open?.lastUsed, undefined);
  assert.equal(previewCvToEdit("missing", wordsIn), undefined);
});

void test("a page the agent fills after Hand back shows each field its step names, and its driver", () => {
  const application = kestrelFill("agent")?.application;
  const last = application?.feed.at(-1);
  assert.ok(last?.kind === "run" && last.live === true);
  const named = last.steps.flatMap(({ detail = "" }) => detail.split(", "));
  const filled = application?.page?.fields.filter(({ value }) => value !== "") ?? [];
  assert.deepEqual(
    filled.map(({ name }) => name),
    named,
  );
  assert.equal(application?.agentDriving, true);
});

void test("the import's new skills are those of its entries that the profile lacks", () => {
  const found = REVIEW.groups.flatMap(({ entries }) => entries.flatMap(({ skills }) => skills));
  assert.deepEqual(
    REVIEW.newSkills,
    [...new Set(found)].filter((skill) => !PROFILE.skills.includes(skill)),
  );
});
