// The words of the Usage page: a count no tool told is never a nought, and a cost never a guess.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import ar from "../../../../locales/ar/app.json" with { type: "json" };
import en from "../../../../locales/en/app.json" with { type: "json" };
import { figuresOf, PERIODS } from "../../../../src/renderer/settings/usage/figures.ts";
import {
  accountWords,
  amountWords,
  bucketWords,
  costFor,
  paidWords,
  periodWords,
  type Speak,
  workWords,
} from "../../../../src/renderer/settings/usage/usage-words.ts";
import type { UsageRow } from "../../../../src/shared/usage.ts";

const i18n = createInstance();
await i18n.init({
  lng: "en",
  resources: { en: { app: en }, ar: { app: ar } },
  ns: ["app"],
  defaultNS: "app",
  fallbackLng: false,
  interpolation: { escapeValue: false },
});
const t = i18n.getFixedT("en");
const EN: Speak = { t, locale: "en", language: "en" };
const AR: Speak = { t: i18n.getFixedT("ar"), locale: "ar", language: "ar" };
const AR_DIGITS: Speak = { ...AR, locale: "ar-u-nu-arab" };

const NONE = { input: null, cacheRead: null, cacheWrite: null, output: null, reasoning: null };
const TOKENS = { input: 1_200_000, cacheRead: 0, cacheWrite: 0, output: 34_000, reasoning: 0 };
const row = (changes: Partial<UsageRow>): UsageRow => ({
  turn: "one",
  at: "2026-12-10T12:00:00.000Z",
  provider: "pi",
  account: null,
  work: "application",
  application: 7,
  model: "made-up",
  ...NONE,
  costUsd: null,
  credits: null,
  ownKey: false,
  ...changes,
});
const of = (...rows: readonly Partial<UsageRow>[]) => figuresOf(rows.map(row), []);

void test("an amount names the tokens and Kiro's credits, and says when no tool told", () => {
  assert.equal(amountWords(EN, of(TOKENS)), "1.23M");
  assert.equal(amountWords(EN, of({ credits: 1 })), "1 credit");
  assert.equal(amountWords(EN, of(TOKENS, { credits: 2.5 })), "1.23M and 2.5 credits");
  assert.equal(amountWords(EN, of({})), "Not reported");
  assert.equal(amountWords(AR, of({})), "لم يُذكر");
});

void test("a cost leaves no doubt about what it holds", () => {
  const own = { ...TOKENS, ownKey: true };
  assert.equal(paidWords(EN, of({ ...own, costUsd: 1.5 })), "$1.50");
  assert.equal(paidWords(EN, of({ ...own, costUsd: 0.0042 })), "$0.0042");
  assert.equal(paidWords(EN, of(own)), "No price set");
  assert.equal(
    paidWords(EN, of({ ...own, costUsd: 1.5 }, { ...own, turn: "two", model: "other" })),
    "At least $1.50",
  );
  assert.equal(
    paidWords(EN, of({ ...TOKENS, costUsd: 3 })),
    "No API key used",
    "a plan is not a bill",
  );
  // A run on the key that told neither tokens nor a cost was still a run on the key.
  assert.equal(paidWords(EN, of({ ownKey: true })), "Not reported");
  assert.equal(costFor(EN, 2.71, 4_400_000), "$2.71 for 4.4M tokens");
  assert.equal(costFor(EN, 0.01, 1), "$0.01 for 1 token");
});

void test("a period is written in the digits the person chose", () => {
  assert.equal(periodWords(EN, 1), "24 hours");
  assert.equal(periodWords(AR, 30), "30 يومًا");
  assert.deepEqual(
    PERIODS.map((days) => periodWords(AR_DIGITS, days)),
    ["٢٤ ساعة", "٧ أيام", "٣٠ يومًا", "٩٠ يومًا"],
  );
});

void test("an account is named as the person named it, and one they removed as that", () => {
  const accounts = [{ id: "work", name: "Work", home: "/made-up" }];
  const named = (account: string | null) =>
    accountWords(t, { provider: "codex", account }, accounts);
  assert.equal(named(null), "Codex");
  assert.equal(named("work"), "Codex · Work");
  assert.equal(named("gone"), "Codex · removed account");
  const setups = [...accounts, { id: "claude-work", name: "Work" }];
  const setup = { provider: "claude", account: "claude-work" } as const;
  assert.equal(accountWords(t, setup, setups), "Claude Code · Work");
});

void test("work is named by its application, the reading of CVs, or as deleted", () => {
  const worked = [
    { id: 7, company: "Fernbrook", role: "Gardener", status: "ready", agentMs: 0 },
    { id: 8, company: null, role: "Gardener", status: "ready", agentMs: 0 },
    { id: 9, company: null, role: null, status: "ready", agentMs: 0 },
  ] as const;
  const named = (work: UsageRow["work"], application: number | null) =>
    workWords(t, { work, application }, worked);
  assert.equal(named("application", 7), "Gardener at Fernbrook");
  assert.equal(named("application", 8), "Gardener");
  assert.equal(named("application", 9), "Application without a name");
  assert.equal(named("application", null), "Deleted applications");
  assert.equal(named("cv", null), "Reading your CVs");
});

void test("a column is named by its hour in a day, and by its day in more", () => {
  const from = new Date(2026, 11, 9, 13).getTime();
  // Newer language data has a narrow space before AM and PM.
  assert.match(bucketWords({ from, to: from + 1 }, 1, "en"), /^1:00\sPM$/u);
  assert.equal(bucketWords({ from, to: from + 1 }, 7, "en"), "Dec 9");
});
