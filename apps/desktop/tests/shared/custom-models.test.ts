import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import {
  CustomModelsSchema,
  modelFault,
  modelIn,
  namesModelOf,
  renamed,
  typedName,
  withCustom,
} from "../../src/shared/custom-models.ts";
import { isCliModelId, isOpenCodeChoice, isPiModelId } from "../../src/shared/settings.ts";

const NONE = { listed: [], custom: [] };
const isCustom = Schema.is(CustomModelsSchema);

void test("a typed model is trimmed and named as a pick names it", () => {
  equal(modelIn("claude", " claude-next "), "claude/claude-next");
  equal(modelIn("codex", " gpt-next\n"), "gpt-next");
  equal(modelIn("pi", "openai/gpt-next"), "openai/gpt-next");
  equal(typedName("claude", "claude/claude-next"), "claude-next");
  equal(typedName("codex", "claude/claude-next"), "claude/claude-next");
});

void test("a model is refused with the reason, as T3 Code gives it", () => {
  const lists = { listed: ["gpt-listed"], custom: [{ id: "gpt-mine" }] };
  equal(modelFault("codex", "  ", lists), "empty");
  equal(modelFault("codex", " gpt-listed ", lists), "listed");
  equal(modelFault("codex", "gpt-mine", lists), "saved");
  equal(modelFault("codex", "gpt-next", lists), undefined);
  equal(modelFault("claude", "gpt-listed", lists), undefined);
  const full = Array.from({ length: 100 }, (_, index) => ({ id: `gpt-${String(index)}` }));
  equal(modelFault("codex", "gpt-next", { listed: [], custom: full }), "full");
});

void test("a model with a space, a control character, a line break or an option's dash is refused", () => {
  const wrong = ["two words", "tab\there", "line\nbreak", "zero\u0000", "\u202Eturned", "--model"];
  for (const text of [...wrong, "x".repeat(201)]) {
    equal(modelFault("codex", text, NONE), "unusable", JSON.stringify(text));
    equal(modelFault("claude", text, NONE), "unusable", JSON.stringify(text));
    equal(isCustom([{ id: text }]), false, JSON.stringify(text));
  }
});

void test("a model that can be added is one a pick of its provider can name", () => {
  const typed = ["gpt-next", "openai/gpt-next", "mistral/large", "vertex/gpt", "opus[1m]", "a/b/c"];
  for (const text of typed) {
    equal(namesModelOf("pi", text), isPiModelId(text), text);
    equal(
      namesModelOf("opencode", text),
      isOpenCodeChoice({ source: "direct", model: text }),
      text,
    );
    equal(namesModelOf("claude", `claude/${text}`), isCliModelId(`claude/${text}`), text);
  }
  equal(namesModelOf("claude", "grok/grok-next"), false);
});

void test("the saved list holds each model once and at most a hundred", () => {
  equal(isCustom([{ id: "gpt-next", name: "Next" }, { id: "gpt-later" }]), true);
  equal(isCustom([{ id: "gpt-next" }, { id: "gpt-next", name: "Next" }]), false);
  equal(isCustom([{ id: "gpt-next", name: " Next" }]), false);
  equal(isCustom([{ id: "gpt-next", name: "" }]), false);
  const many = Array.from({ length: 101 }, (_, index) => ({ id: `gpt-${String(index)}` }));
  equal(isCustom(many), false);
});

void test("a name that says no more than the model is left out", () => {
  const custom = [{ id: "claude/claude-next" }, { id: "claude/later", name: "Later" }];
  const named = renamed("claude", custom, "claude/claude-next", " Next ");
  deepEqual(named, [{ id: "claude/claude-next", name: "Next" }, custom[1]]);
  deepEqual(renamed("claude", named, "claude/claude-next", "claude-next"), custom);
  deepEqual(renamed("claude", named, "claude/claude-next", ""), custom);
});

void test("the person's models follow the listed ones, once each", () => {
  const listed = [{ id: "claude/opus", name: "Opus", reasoningEfforts: ["high"] }];
  const custom = [
    { id: "claude/opus", name: "Mine" },
    { id: "claude/next" },
    { id: "claude/later", name: "Later" },
  ];
  deepEqual(
    withCustom("claude", listed, custom, (model) => ({ ...model, reasoningEfforts: [] })),
    [
      listed[0],
      { id: "claude/next", name: "next", reasoningEfforts: [] },
      { id: "claude/later", name: "Later", reasoningEfforts: [] },
    ],
  );
});
