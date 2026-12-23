import { describe, expect, test } from "bun:test";
import { inOrder, moved, withMenuModels } from "../../src/shared/menu-models.ts";
import { parseSettings } from "../../src/shared/settings.ts";

const pi = { source: "pi", hidden: ["openai/a"], order: [] } as const;

describe("the models of the agent menu", () => {
  test("one provider's entry is replaced, and the others stay", () => {
    const grok = { source: "grok", hidden: [], order: ["grok/two", "grok/one"] } as const;
    const saved = withMenuModels(withMenuModels(undefined, pi), grok);
    expect(saved).toEqual([pi, grok]);
    const shown = { ...pi, hidden: ["openai/b"] };
    expect(withMenuModels(saved, shown)).toEqual([grok, shown]);
    expect(withMenuModels(saved, undefined)).toEqual(saved);
  });

  test("an entry that says nothing is dropped, so the settings are as they were", () => {
    expect(withMenuModels([pi], { source: "pi", hidden: [], order: [] })).toBeUndefined();
  });

  test("the person's order comes first, and a new model comes after it in the provider's order", () => {
    const models = ["a", "new", "b", "newer", "c"];
    expect(inOrder(models, (id) => id, ["c", "a", "gone", "b"])).toEqual([
      "c",
      "a",
      "b",
      "new",
      "newer",
    ]);
    expect(inOrder(models, (id) => id, [])).toEqual(models);
  });

  test("a model moves one place, and stops at either end", () => {
    expect(moved(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moved(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
    expect(moved(["a", "b", "c"], "a", -1)).toEqual(["a", "b", "c"]);
    expect(moved(["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
    expect(moved(["a", "b", "c"], "gone", 1)).toEqual(["a", "b", "c"]);
  });

  test("the settings refuse a provider or a model id the menu cannot have", () => {
    const base = { language: "en", appearance: "light" };
    expect(parseSettings({ ...base, menuModels: [pi] }).menuModels).toEqual([pi]);
    for (const wrong of [
      { ...pi, source: "other" },
      { ...pi, hidden: ["two\nlines"] },
      { ...pi, hidden: [""] },
      { ...pi, order: Array.from({ length: 501 }, (_, at) => `m${String(at)}`) },
    ])
      expect(() => parseSettings({ ...base, menuModels: [wrong] })).toThrow();
  });
});
