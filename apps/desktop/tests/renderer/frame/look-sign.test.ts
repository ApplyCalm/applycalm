// The sidebar's sign of the looks for jobs. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import en from "../../../locales/en/app.json" with { type: "json" };
import { lookSign } from "../../../src/renderer/frame/look-sign.ts";
import type { SavedSearch } from "../../../src/shared/searches.ts";

const AT = "2026-12-27T09:00:00.000Z";
const one = (id: string, look: Partial<NonNullable<SavedSearch["look"]>> = {}) => ({
  id,
  look: { works: false, cut: false, jobs: 12, lookedAt: AT, ...look },
});

async function signs(searches: Parameters<typeof lookSign>[2], visits = {}) {
  const i18n = createInstance();
  await i18n.init({ lng: "en", resources: { en: { translation: en } } });
  return lookSign(i18n.t, "en", searches, visits);
}

void test("one at work comes first, and leads to its list", async () => {
  const found = await signs([one("1"), one("2", { works: true })]);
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
  const cut = await signs([one("1", { cut: true, jobs: 0 })]);
  assert.deepEqual(cut, {
    sign: { kind: "warning", words: "Looking for jobs stopped early" },
    search: "1",
  });
  assert.equal(await signs([{ id: "1", look: null }, one("2", { lookedAt: null })]), undefined);
});
