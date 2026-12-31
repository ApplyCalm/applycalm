// Who the notice names before a provider gets an application's details, in both languages.
import assert from "node:assert/strict";
import { test } from "node:test";
import { startMainI18n } from "../../../../src/main/main-i18n.ts";
import { sharingWords } from "../../../../src/renderer/settings/providers/provider-words.ts";

const i18n = await startMainI18n("en");

void test("the notice names the company that gets the details, as the agent menu's does", () => {
  const t = i18n.getFixedT("en");
  assert.equal(
    sharingWords(t, { cli: "claude", model: "claude/opus" }),
    "Claude Code sends application details to Anthropic under your account. Charges may apply.",
  );
  assert.match(sharingWords(t, { pi: true, model: "mistral/large" }), /^Pi .*\(mistral\)/u);
  assert.match(sharingWords(t, { openCode: true, model: "openai/one" }), /^OpenCode .*\(openai\)/u);
  assert.match(sharingWords(t, { account: "work", model: null }), /^Codex .*OpenAI/u);
});

void test("in both languages every provider has a notice of its own, with no word left out", () => {
  for (const language of ["en", "ar"] as const) {
    const t = i18n.getFixedT(language);
    const words = [
      ...(["claude", "antigravity", "grok", "kiro"] as const).map((cli) =>
        sharingWords(t, { cli, model: `${cli}/one` }),
      ),
      sharingWords(t, { pi: true, model: "openai/one" }),
      sharingWords(t, { openCode: true, model: "openai/one" }),
      sharingWords(t, { account: null, model: null }),
    ];
    assert.equal(new Set(words).size, words.length);
    for (const said of words) assert.doesNotMatch(said, /settings\.|\{\{/u);
  }
});
