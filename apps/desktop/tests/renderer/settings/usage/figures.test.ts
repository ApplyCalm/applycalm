// What the Usage page makes of the counts. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bucketsOf,
  figuresOf,
  groupsOf,
  heightsOf,
  paceOf,
  payersOf,
  periodStart,
} from "../../../../src/renderer/settings/usage/figures.ts";
import type { UsagePrice, UsageRow } from "../../../../src/shared/usage.ts";

const at = (day: number, hour = 12) => new Date(2026, 11, day, hour, 30);
const NOW = at(10);

const row = (changes: Partial<UsageRow> = {}): UsageRow => ({
  turn: "one",
  at: NOW.toISOString(),
  provider: "codex",
  account: null,
  work: "application",
  application: 7,
  model: "made-up-large",
  input: 100,
  cacheRead: 300,
  cacheWrite: 0,
  output: 50,
  reasoning: 20,
  costUsd: null,
  credits: null,
  ownKey: false,
  ...changes,
});
const NONE = { input: null, cacheRead: null, cacheWrite: null, output: null, reasoning: null };
const PRICE: UsagePrice = {
  provider: "codex",
  account: null,
  model: "made-up-large",
  input: 2,
  cacheRead: 1,
  cacheWrite: 3,
  output: 10,
};

const HOUR = 3_600_000;

void test("a period ends now, by the hour for a day and by whole days for more", () => {
  // The last 24 hours, to the minute, so the first hour and the last are only partly in it.
  assert.deepEqual(new Date(periodStart(1, NOW)), new Date(2026, 11, 9, 12, 30));
  assert.deepEqual(new Date(periodStart(7, NOW)), new Date(2026, 11, 4));
  for (const days of [1, 7, 30, 90] as const) {
    const buckets = bucketsOf(days, NOW);
    assert.equal(buckets.length, days === 1 ? 25 : days);
    assert.equal(buckets[0]?.from, periodStart(days, NOW));
    assert.ok(buckets.every(({ to }, index) => to === (buckets[index + 1]?.from ?? to)));
    const last = buckets.at(-1);
    assert.ok(last && last.from <= NOW.getTime() && NOW.getTime() < last.to);
  }
});

for (const [name, day] of [
  ["go forward", "2026-03-29"],
  ["go back", "2026-10-25"],
] as const)
  void test(`where the clocks ${name}, a day has one full column for each hour that passed`, () => {
    const zone = process.env["TZ"];
    process.env["TZ"] = "Europe/Berlin";
    try {
      const now = new Date(`${day}T10:20:00Z`);
      const buckets = bucketsOf(1, now);
      const long = buckets.map(({ from, to }) => (to - from) / HOUR);
      assert.deepEqual(long, [40 / 60, ...Array.from({ length: 24 }, () => 1)]);
      assert.equal(buckets[0]?.from, now.getTime() - 24 * HOUR);
      // Days still begin at the person's midnight, one of them an hour shorter or longer.
      const days = bucketsOf(7, now);
      assert.ok(days.every(({ from }) => new Date(from).getHours() === 0));
      assert.equal(new Set(days.map(({ from }) => new Date(from).getDate())).size, 7);
    } finally {
      if (zone === undefined) delete process.env["TZ"];
      else process.env["TZ"] = zone;
    }
  });

void test("tokens are summed by kind, with thinking apart from the rest a model wrote", () => {
  const figures = figuresOf([row(), row({ turn: "two", reasoning: null })], []);
  assert.deepEqual(figures.kinds, {
    input: 200,
    cacheRead: 600,
    cacheWrite: 0,
    thinking: 20,
    written: 80,
  });
  assert.equal(figures.tokens, 900);
  assert.equal(figures.turns, 2);
  // One of the two did not tell how much of its output was thinking.
  assert.equal(figures.thinkingHidden, true);
  assert.equal(figuresOf([row()], []).thinkingHidden, false);
});

void test("a kind no tool told is not known, which is no nought", () => {
  const codex = row({ cacheWrite: null });
  const { kinds, tokens, cacheHidden } = figuresOf([codex], []);
  assert.deepEqual(
    [kinds.cacheWrite, kinds.cacheRead, tokens, cacheHidden],
    [null, 300, 450, true],
  );
  const plain = figuresOf([row({ cacheRead: 0, reasoning: null })], []);
  assert.deepEqual([plain.kinds.cacheRead, plain.kinds.thinking], [0, null]);
  assert.equal(plain.cacheHidden, false);
  // One tool told, so its count stands, and the page says that others did not.
  const both = figuresOf([codex, row({ turn: "two", cacheWrite: 40 })], []);
  assert.deepEqual([both.kinds.cacheWrite, both.cacheHidden], [40, true]);
  // A tool that told no tokens at all hides nothing of them.
  assert.equal(figuresOf([row({ ...NONE })], []).cacheHidden, false);
});

void test("a million tokens cost what the runs with a cost used, a key and a plan apart", () => {
  const rows = [
    row({ ownKey: true, costUsd: 0.9 }),
    // Neither of these has a cost, so their tokens say nothing of one.
    row({ turn: "two", ownKey: true, model: "other" }),
    row({ turn: "three" }),
    row({ turn: "four", costUsd: 0.45 }),
    // A cost with no tokens beside it.
    row({ turn: "five", ...NONE, costUsd: 7 }),
  ];
  const { paidRate, listedRate } = figuresOf(rows, []);
  assert.deepEqual(
    [paidRate, listedRate].map((rate) => rate?.toFixed(6)),
    ["2000.000000", "1000.000000"],
  );
  const none = figuresOf([row()], []);
  assert.deepEqual([none.paidRate, none.listedRate], [null, null]);
});

void test("a cost says how many tokens it is for, and nothing where a part has no count", () => {
  const costed = row({ ownKey: true, costUsd: 0.9 });
  const uncosted = row({ turn: "two", ownKey: true, model: "other" });
  const plan = row({ turn: "three", costUsd: 0.45 });
  const { tokens, paidTokens, listedTokens } = figuresOf([costed, uncosted, plan], []);
  assert.deepEqual([tokens, paidTokens, listedTokens], [1350, 450, 450]);
  const untold = row({ turn: "four", ...NONE, ownKey: true, costUsd: 7 });
  assert.equal(figuresOf([costed, untold], []).paidTokens, null);
  assert.equal(figuresOf([uncosted], []).paidTokens, null);
});

void test("a turn of two models counts once, and one that told nothing counts with no number", () => {
  const figures = figuresOf([row(), row({ model: "small" }), row({ turn: "quiet", ...NONE })], []);
  assert.equal(figures.turns, 2);
  assert.equal(figures.untold, 1);
  assert.equal(figures.tokens, 900);
  assert.equal(figuresOf([row({ ...NONE })], []).tokens, null);
});

void test("what the person pays never mixes with a figure at API prices", () => {
  const rows = [
    row({ provider: "pi", ownKey: true, costUsd: 0.25 }),
    row({ provider: "claude", costUsd: 4 }),
    row({ provider: "claude", costUsd: 1 }),
  ];
  const { paid, listed, unpriced } = figuresOf(rows, []);
  assert.deepEqual({ paid, listed, unpriced }, { paid: 0.25, listed: 5, unpriced: 0 });
  assert.equal(figuresOf([row()], []).paid, null);
  assert.equal(figuresOf([row()], []).listed, null);
});

void test("a price the person set counts on their own key alone, and before the tool's figure", () => {
  const mine = row({ ownKey: true, costUsd: 9 });
  // 100 read, 300 from the cache and 50 written, each at its price for a million.
  const reckoned = (100 * 2 + 300 * 1 + 50 * 10) / 1_000_000;
  assert.equal(figuresOf([mine], [PRICE]).paid, reckoned);
  assert.equal(figuresOf([mine], [{ ...PRICE, model: "other" }]).paid, 9);
  assert.equal(figuresOf([row()], [PRICE]).paid, null);
  assert.equal(figuresOf([row({ ownKey: true })], []).unpriced, 1);
  assert.equal(figuresOf([row({ ownKey: true })], [PRICE]).unpriced, 0);
});

const paidOn = (one: UsageRow, prices: readonly UsagePrice[]) => figuresOf([one], prices).paid;

void test("an account's price counts for that account alone", () => {
  const mine = row({ ownKey: true });
  const works = row({ turn: "two", ownKey: true, account: "work" });
  assert.equal(paidOn(works, [PRICE]), null);
  const dearer = { ...PRICE, account: "work", output: 1000 };
  assert.equal(paidOn(mine, [dearer]), null);
  assert.equal(paidOn(works, [PRICE, dearer]), (100 * 2 + 300 * 1 + 50 * 1000) / 1_000_000);
  assert.equal(paidOn(mine, [PRICE, dearer]), (100 * 2 + 300 * 1 + 50 * 10) / 1_000_000);
  const unpriced = groupsOf([mine, works], [PRICE], "payer", "cost")
    .filter(({ figures }) => figures.unpriced > 0)
    .map(({ of }) => of.account);
  assert.deepEqual(unpriced, ["work"]);
});

void test("those who pay for a model by the token are the accounts with a key or a price", () => {
  const rows = [
    row({ account: "work", ownKey: true }),
    row({ turn: "two", ownKey: true }),
    row({ turn: "three", account: "plan" }),
    row({ turn: "four", account: "other", ownKey: true, model: "made-up-small" }),
  ];
  const model = { provider: "codex", model: "made-up-large" } as const;
  const prices = [PRICE, { ...PRICE, account: "saved" }];
  assert.deepEqual(payersOf({ rows, prices }, model), [null, "work", "saved"]);
  assert.deepEqual(payersOf({ rows: rows.slice(2), prices: [] }, model), []);
  assert.deepEqual(payersOf({ rows, prices }, { ...model, account: "work" }), ["work"]);
  assert.deepEqual(payersOf({ rows, prices }, { ...model, model: "" }), []);
});

void test("credits stay beside the tokens", () => {
  const figures = figuresOf([row({ ...NONE, provider: "kiro", credits: 1.5 })], []);
  assert.deepEqual([figures.credits, figures.tokens, figures.untold], [1.5, null, 0]);
});

void test("groups go by model, account and work, the most used first", () => {
  const rows = [
    row(),
    row({ turn: "2", provider: "claude", output: 5000 }),
    row({ turn: "3", application: null, output: 60 }),
    row({ turn: "4", application: null, work: "cv", account: "work" }),
  ];
  const keys = (by: "model" | "account" | "application") =>
    groupsOf(rows, [], by, "tokens").map(({ key }) => key);
  assert.deepEqual(keys("model"), ["claude made-up-large", "codex made-up-large"]);
  assert.deepEqual(keys("account"), ["claude ", "codex ", "codex work"]);
  assert.deepEqual(keys("application"), ["7", "deleted", "cv"]);
  const [first] = groupsOf(rows, [], "application", "tokens");
  assert.equal(first?.figures.turns, 2);
});

void test("the chart's top is a round number over the highest column", () => {
  assert.deepEqual(heightsOf([0, 450]), [0, 200, 400, 600]);
  assert.deepEqual(heightsOf([1_300_000]), [0, 500_000, 1_000_000, 1_500_000]);
  assert.deepEqual(heightsOf([0.03]), [0, 0.01, 0.02, 0.03]);
  assert.deepEqual(heightsOf([0, 0]), [0]);
});

void test("a limit is ahead, on or under the pace that lasts until it resets", () => {
  const limit = (usedPercent: number) => ({
    minutes: 300,
    usedPercent,
    resetsAt: new Date(NOW.getTime() + 150 * 60_000).toISOString(),
  });
  assert.equal(paceOf(limit(56), NOW), "ahead");
  assert.equal(paceOf(limit(50), NOW), "on");
  assert.equal(paceOf(limit(44), NOW), "under");
  assert.equal(paceOf({ minutes: null, usedPercent: 50 }, NOW), null);
  assert.equal(paceOf({ minutes: 300, usedPercent: 50 }, NOW), null);
});
