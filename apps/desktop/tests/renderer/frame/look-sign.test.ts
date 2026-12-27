// The sidebar's sign of the looks for jobs. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import en from "../../../locales/en/app.json" with { type: "json" };
import { listLine, lookSign } from "../../../src/renderer/frame/look-sign.ts";
import type { SavedSearch } from "../../../src/shared/searches.ts";

const AT = "2026-12-27T09:00:00.000Z";
const one = (id: string, look: Partial<NonNullable<SavedSearch["look"]>> = {}) => ({
  id,
  look: { now: "ended" as const, jobs: 12, lookedAt: AT, ...look },
});

async function signs(searches: Parameters<typeof lookSign>[2], visits = {}) {
  const i18n = createInstance();
  await i18n.init({ lng: "en", resources: { en: { translation: en } } });
  return lookSign(i18n.t, "en", searches, visits);
}

void test("one at work comes first, and leads to its list", async () => {
  const found = await signs([one("1"), one("2", { now: "reading" })]);
  assert.deepEqual(found, { sign: { kind: "works", words: "Looking now" }, search: "2" });
});

void test("what a look found stands until the person opens its list, and comes back anew", async () => {
  const count = { kind: "count", count: "12", words: "12 jobs found" };
  assert.deepEqual(await signs([one("1")]), { sign: count, search: "1" });
  assert.equal(await signs([one("1")], { "look-1": AT }), undefined);
  const later = one("1", { lookedAt: "2026-12-27T10:00:00.000Z" });
  assert.deepEqual(await signs([later], { "look-1": AT }), { sign: count, search: "1" });
});

void test("two lists count together, and name no single one", async () => {
  const found = await signs([one("1"), one("2", { jobs: 3 })]);
  assert.deepEqual(found, {
    sign: { kind: "count", count: "15", words: "15 jobs found" },
    search: undefined,
  });
});

void test("one that stopped early says so, and a search with no list says nothing", async () => {
  const cut = await signs([one("1", { now: "cut", jobs: 0 })]);
  assert.deepEqual(cut, {
    sign: { kind: "warning", words: "Looking for jobs stopped early" },
    search: "1",
  });
  assert.equal(await signs([{ id: "1", look: null }, one("2", { lookedAt: null })]), undefined);
});

void test("a folder with no application says what its list holds, and one with no list nothing", async () => {
  const i18n = createInstance();
  await i18n.init({ lng: "en", resources: { en: { translation: en } } });
  const line = (look: Partial<NonNullable<SavedSearch["look"]>>) =>
    listLine(i18n.t, "en", one("1", look).look);
  assert.equal(line({ now: "reading", jobs: 0 }), "Looking now");
  assert.equal(line({ now: "comparing" }), "Looking now");
  assert.equal(line({ jobs: 6 }), "6 jobs found");
  assert.equal(line({ now: "cut", jobs: 6 }), "6 jobs found");
  assert.equal(line({ now: "cut", jobs: 0 }), "Looking for jobs stopped early");
  assert.equal(line({ jobs: 0 }), "No new jobs found");
  assert.equal(line({ jobs: 0, lookedAt: null }), undefined);
  assert.equal(listLine(i18n.t, "en", null), undefined);
});
