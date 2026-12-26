import assert from "node:assert/strict";
import { test } from "node:test";
import { listed, staysIn } from "../../../src/renderer/workspace/in-menu.ts";
import type { ItemGroup } from "../../../src/renderer/workspace/picker-models.ts";

const group = (id: string, kind: "model" | "cli", values: readonly string[]): ItemGroup => {
  const source = { id, name: id, kind };
  return {
    id,
    label: id,
    items: values.map((value) => ({
      key: `${id}:${value}`,
      source,
      kind,
      value,
      label: value,
    })),
  };
};
const valuesOf = (shown: ItemGroup) => shown.items.map(({ value }) => value);
const none = () => false;
const isCustom = (source: string, model: string) => source === "openCode" && model !== "other";

void test("a provider nobody changed is listed as it was", () => {
  const grok = group("grok", "cli", ["grok/one", "grok/two"]);
  assert.equal(listed(grok, [{ source: "pi", hidden: ["grok/one"], order: [] }], none), grok);
});

void test("hidden models are left out, unless one is in use or a favorite", () => {
  const grok = group("grok", "cli", ["grok/one", "grok/two", "grok/three"]);
  const entries = [{ source: "grok" as const, hidden: ["grok/one", "grok/two"], order: [] }];
  assert.deepEqual(valuesOf(listed(grok, entries, none)), ["grok/three"]);
  assert.deepEqual(valuesOf(listed(grok, entries, ({ value }) => value === "grok/two")), [
    "grok/two",
    "grok/three",
  ]);
});

void test("the last model a provider lists stays, though the person hid it among others", () => {
  const entries = [{ source: "pi" as const, hidden: ["a", "b"], order: ["b", "a"] }];
  assert.deepEqual(valuesOf(listed(group("pi", "cli", ["a"]), entries, none)), ["a"]);
  assert.deepEqual(valuesOf(listed(group("pi", "cli", ["a", "b"]), entries, none)), ["b"]);
  assert.deepEqual(valuesOf(listed(group("pi", "cli", ["a", "b", "c"]), entries, none)), ["c"]);
});

void test("the default row stays first over the person's order, in every Codex account", () => {
  const entries = [{ source: "codex" as const, hidden: ["", "sol"], order: ["luna", "terra"] }];
  for (const id of ["codex", "codex-00000000-0000-4000-8000-000000000001"])
    assert.deepEqual(
      valuesOf(listed(group(id, "model", ["", "sol", "terra", "own", "luna"]), entries, none)),
      ["", "luna", "terra", "own"],
    );
});

void test("Codex's own model stays while Settings names no other or the application runs on it", () => {
  const agent = {
    account: null,
    model: "terra",
    effort: null,
    serviceTier: null,
  };
  const unnamed = staysIn(new Map(), agent, []);
  assert.equal(unnamed("codex", "sol", true), "default");
  assert.equal(unnamed("codex", "luna", false), undefined);
  const named = staysIn(new Map([["codex", "luna"]]), agent, []);
  assert.equal(named("codex", "luna", false), "default");
  assert.equal(named("codex", "sol", true), undefined);
  const runsOwn = staysIn(new Map([["codex", "luna"]]), { ...agent, model: null }, []);
  assert.equal(runsOwn("codex", "sol", true), "inUse");
  assert.equal(runsOwn("codex", "terra", false), undefined);
});

void test("a model the person typed stays, unless it already does for another reason", () => {
  const starred = [{ source: "openCode", model: "openai/two" }];
  const stays = staysIn(new Map(), undefined, starred, isCustom);
  assert.equal(stays("openCode", "openai/one"), "custom");
  assert.equal(stays("opencode-00000000-0000-4000-8000-000000000001", "openai/one"), "custom");
  assert.equal(stays("openCode", "openai/two"), "favorite");
  assert.equal(stays("openCode", "other"), undefined);
  assert.equal(stays("pi", "openai/one"), undefined);
});

void test("Codex's own model can be hidden once Settings names another agent for new applications", () => {
  const claude = staysIn(new Map([["claude", "claude/opus"]]), undefined, []);
  assert.equal(claude("codex", "sol", true), undefined);
  assert.equal(claude("claude", "claude/opus"), "default");
  assert.equal(claude("claude", "claude/sonnet"), undefined);
});

void test("a provider's entry covers each setup the person added to it", () => {
  const uuid = "00000000-0000-4000-8000-000000000001";
  for (const [source, id] of [
    ["claude", `claude-${uuid}`],
    ["openCode", `opencode-${uuid}`],
    ["openCode", "openCode"],
    ["pi", `pi-${uuid}`],
  ] as const) {
    const shown = listed(
      group(id, "cli", ["a", "b"]),
      [{ source, hidden: ["a"], order: [] }],
      none,
    );
    assert.deepEqual(valuesOf(shown), ["b"]);
  }
});
