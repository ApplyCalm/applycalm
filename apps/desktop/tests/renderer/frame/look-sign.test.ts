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
  look: {
    now: "found" as const,
    jobs: 40,
    about: 12,
    early: false,
    lookedAt: AT,
    endedAt: AT,
    ...look,
  },
});

async function signs(searches: Parameters<typeof lookSign>[2], visits = {}) {
  const i18n = createInstance();
  await i18n.init({ lng: "en", resources: { en: { translation: en } } });
  return lookSign(i18n.t, "en", searches, visits);
}

void test("one at work comes first, and leads to its list", async () => {
  const found = await signs([one("1"), one("2", { now: "reading", endedAt: null })]);
  assert.deepEqual(found, { sign: { kind: "works", words: "Looking now" }, search: "2" });
});

void test("the new jobs of a look stand until the person opens its list, and come back anew", async () => {
  const count = { kind: "count", count: "12", words: "12 jobs found" };
  assert.deepEqual(await signs([one("1")]), { sign: count, search: "1" });
  assert.equal(await signs([one("1")], { "look-1": AT }), undefined);
  const later = one("1", { endedAt: "2026-12-27T10:00:00.000Z" });
  assert.deepEqual(await signs([later], { "look-1": AT }), { sign: count, search: "1" });
});

void test("a list whose reading stopped early says so after its count, and two together do not", async () => {
  const early = one("1", { early: true });
  const words = "12 jobs found. Reading stopped early.";
  assert.deepEqual((await signs([early]))?.sign, { kind: "count", count: "12", words });
  assert.deepEqual((await signs([early, one("2")]))?.sign.words, "24 jobs found");
});

void test("two lists count together, and name no single one", async () => {
  const found = await signs([one("1"), one("2", { about: 3 })]);
  assert.deepEqual(found, {
    sign: { kind: "count", count: "15", words: "15 jobs found" },
    search: undefined,
  });
});

void test("a comparison that ended while the person was away has a sign of its own", async () => {
  const later = one("1", { now: "compared", endedAt: "2026-12-27T10:00:00.000Z" });
  assert.deepEqual(await signs([later], { "look-1": AT }), {
    sign: { kind: "count", count: "12", words: "12 jobs compared with your profile" },
    search: "1",
  });
});

void test("a web search says how many pages it found, and jobs count before pages", async () => {
  const pages = one("1", { now: "pages", jobs: 0, about: 3 });
  assert.deepEqual(await signs([pages]), {
    sign: { kind: "count", count: "3", words: "3 pages with jobs found" },
    search: "1",
  });
  assert.deepEqual(await signs([pages, one("2")]), {
    sign: { kind: "count", count: "12", words: "12 jobs found" },
    search: "2",
  });
  assert.equal(await signs([pages], { "look-1": AT }), undefined);
});

void test("a question comes before one that stopped early, and each says what it is", async () => {
  const cut = one("1", { now: "cut", about: 0 });
  const early = { kind: "warning", words: "Looking for jobs stopped early" };
  const asks = { kind: "warning", words: "Find jobs needs your yes" };
  assert.deepEqual(await signs([cut, one("3")]), { sign: early, search: "1" });
  assert.deepEqual(await signs([cut, one("2", { now: "asks" })]), { sign: asks, search: "2" });
});

void test("a look with nothing new, one with no page and a search with none say nothing", async () => {
  const none = one("1", { now: "none", about: 0 });
  const noPages = one("4", { now: "noPages", about: 0 });
  const unread = one("2", { now: "ended", lookedAt: null, endedAt: null });
  assert.equal(await signs([none, noPages, unread, { id: "3", look: null }]), undefined);
});

void test("a folder with no application says what its list holds, and one with no list nothing", async () => {
  const i18n = createInstance();
  await i18n.init({ lng: "en", resources: { en: { translation: en } } });
  const line = (look: Partial<NonNullable<SavedSearch["look"]>>) =>
    listLine(i18n.t, "en", one("1", look).look);
  assert.equal(line({ now: "reading", jobs: 0 }), "Looking now");
  assert.equal(line({ now: "comparing" }), "Looking now");
  assert.equal(line({ now: "searching", jobs: 0 }), "Looking now");
  assert.equal(line({ now: "pages", jobs: 0, about: 3 }), "3 pages to look at");
  assert.equal(line({ now: "noPages", jobs: 0 }), "No page with such jobs found");
  assert.equal(line({ now: "asks" }), "Find jobs needs your yes");
  assert.equal(line({ jobs: 6 }), "6 jobs found");
  assert.equal(line({ now: "cut", jobs: 6 }), "6 jobs found");
  assert.equal(line({ now: "cut", jobs: 0 }), "Looking for jobs stopped early");
  assert.equal(line({ now: "none", jobs: 0 }), "No new jobs found");
  assert.equal(line({ now: "ended", jobs: 0, lookedAt: null }), undefined);
  assert.equal(listLine(i18n.t, "en", null), undefined);
});
