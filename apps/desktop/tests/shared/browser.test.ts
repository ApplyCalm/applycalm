import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import {
  AddressTextSchema,
  BoundsSchema,
  LONGEST_PHRASE,
  PageAskSchema,
  pageOnShow,
  parsePageFindEvent,
  parseTabState,
  PlaceSchema,
  toWindowPixels,
} from "../../src/shared/browser.ts";

const isBounds = Schema.is(BoundsSchema);
const isPlace = Schema.is(PlaceSchema);
const isAddressText = Schema.is(AddressTextSchema);

void test("two tabs at one address and one place are two pages, as is one that loads again", () => {
  const address = "https://jobs.example.test/apply";
  const at = (id: number, visit = 1) => ({
    address,
    title: "Apply",
    canGoBack: false,
    canGoForward: false,
    loading: false,
    tabs: [{ id, title: "Apply", address, visit }],
    shown: 0,
    look: "system" as const,
  });
  assert.equal(pageOnShow(at(1)), pageOnShow(at(1)));
  assert.notEqual(pageOnShow(at(1)), pageOnShow(at(2)));
  assert.notEqual(pageOnShow(at(1)), pageOnShow(at(1, 2)));
});

void test("bounds are whole, finite pixels inside a window", () => {
  assert.ok(isBounds({ x: 648, y: 80, width: 632, height: 720 }));
  for (const bad of [
    { x: -1, y: 0, width: 10, height: 10 },
    { x: 0, y: 0, width: Number.NaN, height: 10 },
    { x: 0, y: 0, width: Number.POSITIVE_INFINITY, height: 10 },
    { x: 0, y: 0, width: 100_001, height: 10 },
    { x: 0.5, y: 0, width: 10, height: 10 },
    { x: 0, y: 0, width: 10 },
  ])
    assert.ok(!isBounds(bad), JSON.stringify(bad));
});

void test("a place is bounds, or null to hide the view", () => {
  assert.ok(isPlace(null));
  assert.ok(isPlace({ x: 0, y: 0, width: 10, height: 10 }));
  assert.ok(!isPlace(undefined));
});

void test("the address text is a string of at most 2048 characters", () => {
  assert.ok(isAddressText("jobs.example.test"));
  assert.ok(!isAddressText("a".repeat(2049)));
  assert.ok(!isAddressText(42));
});

void test("a tab's state is read whole, or not at all", () => {
  const state = {
    address: "https://jobs.example.test/",
    title: "Support Engineer",
    canGoBack: false,
    canGoForward: false,
    loading: false,
    tabs: [{ id: 3, title: "Support Engineer", address: "https://jobs.example.test/", visit: 1 }],
    shown: 0,
    look: "system",
  };
  assert.deepEqual(parseTabState(state), state);
  assert.deepEqual(parseTabState({ ...state, failed: "ERR_NAME_NOT_RESOLVED" }), {
    ...state,
    failed: "ERR_NAME_NOT_RESOLVED",
  });
  assert.throws(() => parseTabState({ ...state, loading: "no" }));
  assert.throws(() => parseTabState({ ...state, shown: -1 }));
  const unnumbered = { title: "Support Engineer", address: "https://jobs.example.test/" };
  assert.throws(() => parseTabState({ ...state, tabs: [unnumbered] }));
  assert.throws(() => parseTabState({ ...state, tabs: [{ id: 3, title: "Support Engineer" }] }));
});

void test("the page's bounds become the window's pixels at the window's zoom", () => {
  const bounds = { x: 648, y: 80, width: 632, height: 720 };
  assert.deepEqual(toWindowPixels(bounds, 1), bounds);
  assert.deepEqual(toWindowPixels(bounds, 1.2), { x: 778, y: 96, width: 758, height: 864 });
  assert.deepEqual(toWindowPixels(bounds, 0.5), { x: 324, y: 40, width: 316, height: 360 });
});

void test("a search of the page holds a phrase no longer than the bar takes", () => {
  const isAsk = Schema.is(PageAskSchema);
  const ask = { text: "x".repeat(LONGEST_PHRASE), forward: true, fresh: true };
  assert.ok(isAsk(ask));
  assert.ok(!isAsk({ ...ask, text: `${ask.text}x` }));
  assert.ok(!isAsk({ text: "hive" }));
});

void test("the find bar hears a request, whole counts or an end, and nothing else", () => {
  const found = { kind: "found", text: "engineer", at: 0, of: 0 };
  assert.deepEqual(parsePageFindEvent(found), found);
  for (const bad of [
    { ...found, at: -1, of: 3 },
    { ...found, at: 1.5, of: 3 },
    { kind: "found", at: 0, of: 0 },
    { kind: "found", text: "engineer" },
    { kind: "taken" },
  ])
    assert.throws(() => parsePageFindEvent(bad), JSON.stringify(bad));
});
