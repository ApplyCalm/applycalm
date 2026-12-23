import assert from "node:assert/strict";
import { test } from "node:test";
import { listed } from "../../../src/renderer/workspace/in-menu.ts";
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

void test("the default row stays first over the person's order, in every Codex account", () => {
  const entries = [{ source: "codex" as const, hidden: ["", "sol"], order: ["luna", "terra"] }];
  for (const id of ["codex", "codex-00000000-0000-4000-8000-000000000001"])
    assert.deepEqual(
      valuesOf(listed(group(id, "model", ["", "sol", "terra", "own", "luna"]), entries, none)),
      ["", "luna", "terra", "own"],
    );
});
