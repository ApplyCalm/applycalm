import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import ar from "../../../locales/ar/app.json" with { type: "json" };
import en from "../../../locales/en/app.json" with { type: "json" };
import {
  changedWords,
  goesToWords,
  takesOverWords,
} from "../../../src/renderer/workspace/handover-words.ts";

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

const OWN = { account: null, accountName: null, model: null, effort: null, serviceTier: null };
const OPUS = { ...OWN, cli: "claude", model: "claude/opus" } as const;
const SONNET = { ...OPUS, model: "claude/sonnet" } as const;
const GROK = { ...OWN, cli: "grok", model: "grok/sample" } as const;
const PI = { ...OWN, pi: true, model: "mistral/large" } as const;
const DIRECT = { ...OWN, openCode: true, model: "mistral/large" } as const;

void test("the agent that takes an application over is named with who gets the details", () => {
  assert.equal(
    takesOverWords(t, OPUS),
    "Claude Code takes over this application and sends its details to Anthropic under your account. Charges may apply. You can change the agent later.",
  );
  assert.match(
    takesOverWords(t, OWN),
    /^Codex takes over .* such as OpenAI\. Charges may apply\./u,
  );
  assert.match(takesOverWords(t, PI), /^Pi takes over .* to mistral under/u);
});

void test("OpenCode's search company is named before the press on an application with no link", () => {
  for (const language of ["en", "ar"] as const) {
    const say = i18n.getFixedT(language);
    const words = takesOverWords(say, DIRECT, true);
    for (const name of ["OpenCode", "mistral", "TinyFish"]) assert.ok(words.includes(name), name);
    assert.doesNotMatch(words, /limits\.|\{\{/u);
    // With a link nothing is searched for, and the other agents search through their own provider.
    assert.doesNotMatch(takesOverWords(say, DIRECT), /TinyFish/u);
    assert.equal(takesOverWords(say, OPUS, true), takesOverWords(say, OPUS));
  }
});

void test("the line under the box names who gets what is written", () => {
  assert.equal(goesToWords(t, OPUS), "What you write here goes to Anthropic through Claude Code");
  assert.equal(goesToWords(t, OWN), "What you write here goes to your AI provider through Codex");
});

void test("a fallback agent that changed is named, with its model where the provider is the same", () => {
  assert.equal(
    changedWords(t, GROK, OPUS),
    "Your fallback agent is now Claude Code. Nothing was sent. To go on with it, press Continue with Claude Code.",
  );
  assert.equal(
    changedWords(t, OPUS, SONNET),
    "Your fallback agent is now Claude Code with sonnet. Nothing was sent. To go on with it, press Continue with Claude Code.",
  );
  assert.match(changedWords(t, SONNET, { ...OPUS, model: null }), /is now Claude Code\. Nothing/u);
});

void test("with no other agent to name, the words ask to check the choices", () => {
  assert.equal(changedWords(t, OPUS, undefined), en.limits.fallbackChanged);
  // The page still shows the agent that was refused until it reads the application again.
  assert.equal(changedWords(t, OPUS, OPUS), en.limits.fallbackChanged);
});

void test("both languages say all of it with no word left out", () => {
  for (const language of ["en", "ar"] as const) {
    const say = i18n.getFixedT(language);
    const words = [OPUS, OWN, PI].flatMap((agent) => [
      takesOverWords(say, agent),
      goesToWords(say, agent),
    ]);
    words.push(changedWords(say, GROK, OPUS), changedWords(say, OPUS, SONNET));
    assert.equal(new Set(words).size, words.length);
    for (const said of words) assert.doesNotMatch(said, /limits\.|composer\.|\{\{/u);
  }
});
