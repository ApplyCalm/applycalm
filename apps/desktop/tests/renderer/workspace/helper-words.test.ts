// What a helper's row and a screen reader say, in both languages, for every way it can stand.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import ar from "../../../locales/ar/app.json" with { type: "json" };
import en from "../../../locales/en/app.json" with { type: "json" };
import { duration } from "../../../src/renderer/format.ts";
import type { HelperRow } from "../../../src/renderer/preview/helper-row.ts";
import {
  answerOf,
  askerOf,
  askWords,
  helperEnd,
  standingOf,
  taskOf,
} from "../../../src/renderer/workspace/helper-words.ts";

const STATES = [
  "working",
  "finished",
  "failed",
  "byPerson",
  "turnEnded",
  "appClosed",
  "unknown",
  "asking",
  "declined",
] as const;
const i18n = createInstance();
await i18n.init({
  lng: "en",
  resources: { en: { app: en }, ar: { app: ar } },
  ns: ["app"],
  defaultNS: "app",
  fallbackLng: false,
  interpolation: { escapeValue: false },
});
const brief = (text: string) => text.slice(0, "Check".length);
const row = (state: HelperRow["state"], seconds: number | null = 75): HelperRow => ({
  id: 3,
  state,
  seconds,
  task: "Check the gaps",
});

for (const language of ["en", "ar"] as const) {
  const t = i18n.getFixedT(language);

  void test(`in ${language}, each way a helper can stand reads differently, with no word left out`, () => {
    const words = STATES.map((state) => standingOf(t, row(state), language));
    assert.equal(new Set(words).size, STATES.length);
    for (const said of words) assert.doesNotMatch(said, /feed\.helper|\{\{/);
    // A line that wraps must not part a number from its unit.
    const time = duration(75, language);
    assert.match(time, /\s/u);
    for (const said of words.slice(0, 5))
      assert.ok(said.includes(time.replaceAll(/\s/gu, String.fromCharCode(160))), said);
  });

  void test(`in ${language}, a helper stopped before the person's yes says that it never started`, () => {
    const { notStarted, workingNow } = { en, ar }[language].feed.helper;
    for (const state of ["byPerson", "turnEnded"] as const)
      assert.equal(standingOf(t, row(state, null), language), notStarted);
    assert.equal(standingOf(t, row("working", null), language), workingNow);
  });

  void test(`in ${language}, a failed helper says why in place of an answer, and an old one says nothing`, () => {
    const failed = row("failed");
    const words = [
      answerOf(t, { ...failed, why: "outOfTime" }),
      answerOf(t, { ...failed, why: "noAnswer" }),
      answerOf(t, { ...failed, why: "notReady" }),
      answerOf(t, { ...failed, why: "providerChanged" }),
      answerOf(t, { ...failed, why: "siteTakenBack" }),
    ];
    const { outOfTime, noAnswer, notReady, providerChanged, siteTakenBack } = { en, ar }[language]
      .feed.helper;
    assert.deepEqual(words, [outOfTime, noAnswer, notReady, providerChanged, siteTakenBack]);
    assert.equal(answerOf(t, failed), undefined);
    assert.equal(answerOf(t, { ...row("finished"), result: "No gap." }), "No gap.");
  });
}

void test("a screen reader hears nothing of a helper at work, then its end with its task made brief", () => {
  const t = i18n.getFixedT("en");
  for (const state of ["asking", "working"] as const)
    assert.equal(helperEnd(t, row(state), brief), undefined);
  assert.equal(helperEnd(t, row("finished"), brief), "A helper finished: Check");
  assert.equal(helperEnd(t, row("failed"), brief), "A helper failed: Check");
  for (const state of ["declined", "byPerson", "turnEnded", "appClosed", "unknown"] as const)
    assert.equal(helperEnd(t, row(state), brief), "A helper stopped: Check");
});

void test("a helper the person asked is told apart from one the agent asked", () => {
  for (const language of ["en", "ar"] as const) {
    const t = i18n.getFixedT(language);
    const { name, yours } = { en, ar }[language].feed.helper;
    assert.equal(askerOf(t, row("working")), name);
    assert.equal(askerOf(t, { ...row("working"), forPerson: true }), yours);
    assert.notEqual(name, yours);
  }
});

void test("a helper whose task was not kept says so", () => {
  const t = i18n.getFixedT("en");
  assert.equal(taskOf(t, { id: 3, state: "failed", seconds: 1 }), en.feed.helper.noTask);
});

void test("the words over Allow name Codex's place, and say when it is another one", () => {
  const asks = row("asking", null);
  const claude = {
    ...asks,
    agent: {
      cli: "claude" as const,
      name: null,
      model: "claude/opus",
      effort: null,
      serviceTier: null,
    },
  };
  const place = "https://llm.made-up.example";
  for (const lng of ["en", "ar"]) {
    const t = i18n.getFixedT(lng);
    const other = askWords(t, claude);
    assert.match(other.who ?? "", /Anthropic/u);
    assert.equal(other.covers, t("feed.helper.askOnce"));
    const own = askWords(t, { ...asks, sends: { place: null } });
    assert.match(own.who ?? "", /OpenAI/u);
    assert.deepEqual([own.place, own.moved], [null, undefined]);
    const elsewhere = askWords(t, { ...asks, sends: { place, moved: true } });
    assert.doesNotMatch(elsewhere.who ?? "", /OpenAI/u);
    assert.equal(elsewhere.place, place);
    assert.equal(elsewhere.moved, t("feed.helper.moved"));
    assert.equal(elsewhere.covers, t("feed.helper.askCodex"));
    assert.notEqual(elsewhere.covers, other.covers);
  }
});

void test("the person's own Codex begins with an Arabic word in Arabic, so it reads in order", () => {
  for (const words of [ar.composer.ownCodex, ar.settings.providers.ownCodex])
    assert.match(words, /^\p{Script=Arabic}/u);
});
