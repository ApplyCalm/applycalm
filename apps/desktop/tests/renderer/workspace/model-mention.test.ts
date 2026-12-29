// The "@" menu of the message box, which names a model for a helper to work on. An address, a
// pasted name and a draft put back open nothing (composerTrigger.ts, composerModelMentions.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  askable,
  mentionAt,
  modelName,
  named,
  typedSign,
  withoutMention,
} from "../../../src/renderer/workspace/model-mention.ts";
import type { Item, ItemGroup, Source } from "../../../src/renderer/workspace/picker-models.ts";

const source = (id: string, name: string, kind: Source["kind"]): Source => ({ id, name, kind });
const CODEX = source("codex", "Your Codex", "model");
const WORK = source("codex-1", "Work", "model");
const CLAUDE = source("claude", "Claude Code", "cli");
const PI = source("pi", "Pi", "pi");
const OPENCODE = source("openCode", "OpenCode", "openCode");
const item = (from: Source, value: string, label: string, more: Partial<Item> = {}): Item => ({
  key: `${from.id}:${value}`,
  source: from,
  kind: from.kind,
  value,
  label,
  ...more,
});
const GROUPS: readonly ItemGroup[] = [
  { id: "accounts", label: "Account", items: [item(WORK, "codex-1", "Work", { kind: "account" })] },
  {
    id: "codex",
    label: "Your Codex",
    items: [item(CODEX, "", "Codex default (GPT-5.5)"), item(CODEX, "gpt-5.5", "GPT-5.5")],
  },
  { id: "codex-1", label: "Work", items: [item(WORK, "gpt-5.5", "GPT-5.5")] },
  {
    id: "claude",
    label: "Claude Code",
    items: [
      item(CLAUDE, "claude/opus", "Opus 4.6", { alias: "claude/opus" }),
      item(CLAUDE, "claude/gone", "gone", { unavailable: true }),
    ],
  },
  { id: "pi", label: "Pi", items: [item(PI, "mistral/large", "mistral/large")] },
  { id: "openCode", label: "OpenCode", items: [item(OPENCODE, "openai/one", "openai/one")] },
];
const MODELS = askable(GROUPS);
const found = (query: string) => named([MODELS], modelName, query).map(({ key }) => key);

void test("an @ names a model at the start of any word, up to the caret", () => {
  assert.deepEqual(mentionAt("@", 1), { query: "", start: 0, end: 1 });
  assert.deepEqual(mentionAt("Ask @op", 7), { query: "op", start: 4, end: 7 });
  assert.deepEqual(mentionAt("Ask\n@op", 7), { query: "op", start: 4, end: 7 });
  assert.deepEqual(mentionAt("Ask @opus now", 6), { query: "o", start: 4, end: 6 });
  assert.equal(mentionAt("Ask @opus now", 13), undefined);
  assert.equal(mentionAt("Ask", 3), undefined);
});

void test("an address names no model, wherever the caret stands in it", () => {
  const address = "Write to nour@example.com";
  for (let caret = 0; caret <= address.length; caret += 1)
    assert.equal(mentionAt(address, caret), undefined);
  assert.equal(typedSign("nour@", 5, "insertText"), undefined);
});

void test("only an @ the person types opens the menu", () => {
  assert.equal(typedSign("Ask @", 5, "insertText"), 4);
  assert.equal(typedSign("Ask /", 5, "insertText"), 4);
  assert.equal(typedSign("اسأل @", 6, "insertCompositionText"), 5);
  for (const how of [
    "insertFromPaste",
    "insertFromDrop",
    "historyUndo",
    "deleteContentBackward",
    "",
  ])
    assert.equal(typedSign("Ask @", 5, how), undefined, how);
  // A letter after an @ that is already there types no @.
  assert.equal(typedSign("Ask @o", 6, "insertText"), undefined);
});

const pick = (text: string, caret: number) => {
  const at = mentionAt(text, caret);
  assert.ok(at);
  return withoutMention(text, at);
};

void test("a pick takes the name out and leaves the words around it, with the caret in its place", () => {
  assert.deepEqual(pick("@op", 3), { text: "", caret: 0 });
  assert.deepEqual(pick("Ask @op", 7), { text: "Ask ", caret: 4 });
  assert.deepEqual(pick("Ask @op about maps", 7), { text: "Ask about maps", caret: 4 });
  assert.deepEqual(pick("@op about maps", 3), { text: "about maps", caret: 0 });
  assert.deepEqual(pick("Ask @maps", 5), { text: "Ask maps", caret: 4 });
});

void test("the list holds each model that can be asked, and what a pick of it sends", () => {
  const codex = { effort: null, serviceTier: null };
  assert.deepEqual(
    MODELS.map(({ key, agent }) => [key, agent]),
    [
      ["codex:", { ...codex, account: null, model: null }],
      ["codex:gpt-5.5", { ...codex, account: null, model: "gpt-5.5" }],
      ["codex-1:gpt-5.5", { ...codex, account: "codex-1", model: "gpt-5.5" }],
      ["claude:claude/opus", { cli: "claude", model: "claude/opus" }],
      ["pi:mistral/large", { pi: true, model: "mistral/large" }],
      ["openCode:openai/one", { openCode: true, model: "openai/one" }],
    ],
  );
});

void test("the models the person starred come first, and each model stands once", () => {
  const starred = GROUPS.flatMap(({ items, ...group }) => {
    const mine = items.filter(({ key }) =>
      ["claude:claude/opus", "claude:claude/gone"].includes(key),
    );
    return mine.length > 0 ? [{ ...group, items: mine }] : [];
  });
  const models = askable(GROUPS, starred);
  const keys = models.map(({ key }) => key);
  assert.equal(keys[0], "claude:claude/opus");
  assert.deepEqual(
    keys.slice(1),
    found("").filter((key) => key !== "claude:claude/opus"),
  );
  assert.equal(named([models], modelName, "o")[0]?.key, "claude:claude/opus");
});

void test("a name finds a model by the start of its words or of its provider's", () => {
  assert.equal(found("").length, MODELS.length);
  assert.deepEqual(found("OPUS"), ["claude:claude/opus"]);
  assert.deepEqual(found("claude"), ["claude:claude/opus"]);
  assert.deepEqual(found("work"), ["codex-1:gpt-5.5"]);
  assert.deepEqual(found("work-gpt"), ["codex-1:gpt-5.5"]);
  assert.deepEqual(found("mist"), ["pi:mistral/large"]);
  assert.deepEqual(found("pus"), ["claude:claude/opus"]);
  assert.deepEqual(found("gpt55"), ["codex:", "codex:gpt-5.5", "codex-1:gpt-5.5"]);
  assert.deepEqual(found("nobody"), []);
});

/** The names a search finds among an application, an entry and two models. */
const findAll = (query: string, ...names: [string, string]) =>
  named([...names.map((name) => [name]), ["Opus 4.6", "GPT-5.5"]], (name) => name, query);

void test("each group of the menu is searched by itself, and one where a word begins stands first", () => {
  assert.deepEqual(findAll("pus", "Pusher", "Map renderer"), ["Pusher", "Opus 4.6"]);
  assert.deepEqual(findAll("gpt55", "Tern Labs", "GPT55 migration"), [
    "GPT55 migration",
    "GPT-5.5",
  ]);
  assert.deepEqual(findAll("opus", "Magnopus", "Map renderer"), ["Opus 4.6", "Magnopus"]);
  assert.deepEqual(findAll("", "Tern Labs", "Map renderer"), [
    "Tern Labs",
    "Map renderer",
    "Opus 4.6",
    "GPT-5.5",
  ]);
});

void test("a model of an added setup asks a helper on that setup", () => {
  const uuid = "00000000-0000-4000-8000-000000000001";
  const asked = (["claude", "pi", "opencode"] as const).map((provider) => {
    const kind = provider === "claude" ? "cli" : provider === "pi" ? "pi" : "openCode";
    const from = source(`${provider}-${uuid}`, "Work", kind);
    return askable([{ id: from.id, label: "Work", items: [item(from, "a/b", "B")] }])[0]?.agent;
  });
  assert.deepEqual(asked, [
    { cli: "claude", account: `claude-${uuid}`, model: "a/b" },
    { pi: true, account: `pi-${uuid}`, model: "a/b" },
    { openCode: true, account: `opencode-${uuid}`, model: "a/b" },
  ]);
});
