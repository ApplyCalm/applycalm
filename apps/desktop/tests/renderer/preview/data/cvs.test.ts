import assert from "node:assert/strict";
import { test } from "node:test";
import { CVS, findCv } from "../../../../src/renderer/preview/data/cvs.ts";
import { SETTLED, WORKING_ON } from "../../../../src/renderer/preview/data/index.ts";
import { OTHERS } from "../../../../src/renderer/preview/data/others.ts";
import { findEntry } from "../../../../src/renderer/preview/data/profile.ts";
import type { Cv } from "../../../../src/renderer/preview/model.ts";

const entriesOf = (cv: Cv) =>
  cv.sections.flatMap((section) => section.lines.map((line) => line.entry));
const opened = [...WORKING_ON, ...SETTLED];
const fitCards = opened.flatMap((application) =>
  application.feed.flatMap((item) => (item.kind === "fit" ? [{ application, item }] : [])),
);

void test("the person keeps several CVs, each with a name of its own", () => {
  assert.ok(CVS.length > 1, "one CV only");
  assert.equal(new Set(CVS.map((cv) => cv.id)).size, CVS.length);
  assert.equal(new Set(CVS.map((cv) => cv.name)).size, CVS.length);
});

void test("every entry a CV shows is in the profile, and shows once", () => {
  for (const cv of CVS) {
    const entries = entriesOf(cv);
    assert.ok(entries.length > 0, `${cv.id} shows no entry`);
    assert.deepEqual(
      entries.filter((id) => findEntry(id) === undefined),
      [],
      cv.id,
    );
    assert.equal(new Set(entries).size, entries.length, cv.id);
  }
});

void test("every CV an application names is one of the person's CVs", () => {
  const named = [
    ...fitCards.map(({ item }) => item.cv),
    ...opened.flatMap((application) => (application.cv === undefined ? [] : [application.cv.from])),
    ...OTHERS.flatMap((kept) => (kept.cv === undefined ? [] : [kept.cv.from])),
  ];
  assert.ok(named.length > 0, "no application names a CV");
  assert.deepEqual(
    named.filter((id) => findCv(id) === undefined),
    [],
  );
});

void test("the CV proposed or sent for a job is in the job's language", () => {
  const proposed = fitCards.filter(
    ({ application, item }) => findCv(item.cv)?.language !== application.page?.language,
  );
  const sent = OTHERS.filter(
    (kept) => kept.cv !== undefined && findCv(kept.cv.from)?.language !== kept.job?.language,
  );
  assert.deepEqual(
    [...proposed.map(({ application }) => application.id), ...sent.map((kept) => kept.id)],
    [],
  );
});

void test("an application's CV fact names the CV its fit card chose", () => {
  const made = fitCards.filter(({ application }) => application.cv !== undefined);
  assert.ok(made.length > 0, "no application has a CV made for it yet");
  for (const { application, item } of made) {
    assert.ok(item.chosen, `${application.id} has a CV before its fit card was chosen`);
    assert.equal(application.cv?.from, item.cv, application.id);
  }
});

void test("the fit card that waits on the person proposes a CV other than the first", () => {
  const waiting = fitCards.filter(({ item }) => !item.chosen);
  assert.equal(waiting.length, 1);
  assert.notEqual(waiting[0]?.item.cv, CVS[0]?.id);
});

void test("a CV was last used by the latest fit card that chose it", () => {
  for (const cv of CVS) {
    const uses = fitCards
      .filter(({ item }) => item.chosen && item.cv === cv.id)
      .map(({ item }) => item.at.getTime());
    assert.ok(uses.length > 0, `${cv.id} was never chosen`);
    assert.equal(cv.lastUsed.getTime(), Math.max(...uses), cv.id);
  }
});
