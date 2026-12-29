import { describe, expect, test } from "bun:test";
import {
  hiddenOf,
  inOrder,
  moved,
  withMenuModels,
  withModel,
  withMove,
} from "../../src/shared/menu-models.ts";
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
});

describe("a change of the agent menu's list", () => {
  test("the first model stays when the provider lists only hidden ones", () => {
    const entry = { source: "pi", hidden: ["a", "b"], order: ["b", "a"] } as const;
    expect(hiddenOf(["a"], entry)).toEqual([]);
    expect(hiddenOf(["a", "b"], entry)).toEqual(["a"]);
    expect(hiddenOf(["a", "b", "c"], entry)).toEqual(["b", "a"]);
    expect(hiddenOf([], entry)).toEqual([]);
  });

  test("a model is hidden or shown beside the others, and the last one stays", () => {
    const none = { source: "pi", hidden: [], order: [] } as const;
    const ids = ["a", "b", "c"];
    const one = withModel(none, ids, { id: "a", shown: false });
    const two = withModel(one, ids, { id: "b", shown: false });
    expect(two.hidden).toEqual(["a", "b"]);
    expect(withModel(two, ids, { id: "c", shown: false })).toEqual(two);
    expect(withModel(two, ids, { id: "a", shown: true }).hidden).toEqual(["b"]);
    // One the provider does not list now keeps what the person chose for it.
    const gone = { ...none, hidden: ["gone", "a"] };
    expect(withModel(gone, ids, { id: "b", shown: false }).hidden).toEqual(["gone", "a", "b"]);
    // The one that stays by the rule above stays when another is shown beside it.
    const all = { ...none, hidden: ["a", "b"] };
    expect(withModel(all, ["a", "b"], { id: "b", shown: true }).hidden).toEqual([]);
  });
});

describe("a full or partly listed agent menu", () => {
  test("a model the provider does not list now keeps its place among the others", () => {
    const entry = { source: "pi", hidden: [], order: ["a", "b", "c", "d"] } as const;
    const move = (id: string, step: 1 | -1) => withMove(entry, ["a", "c", "d"], { id, step }).order;
    expect(move("d", -1)).toEqual(["a", "b", "d", "c"]);
    expect(move("a", 1)).toEqual(["c", "b", "a", "d"]);
    expect(withMove(entry, ["a", "c", "d", "new"], { id: "new", step: -1 }).order).toEqual([
      "a",
      "b",
      "c",
      "new",
      "d",
    ]);
  });

  test("a change of a long list can be saved, and forgets no choice", () => {
    const base = { language: "en", appearance: "light" };
    const before = Array.from({ length: 501 }, (_, at) => `m${String(at)}`);
    const listed = ["fresh", ...before.slice(1), "last"];
    const full = { source: "pi", hidden: before, order: before } as const;
    const next = withMove(full, listed, { id: "m3", step: 1 });
    expect(next.order).toHaveLength(503);
    expect(next.order[0]).toBe("m0");
    const hides = withModel(full, listed, { id: "fresh", shown: false });
    // The one the provider does not list now stays hidden for when it comes back.
    expect(hides.hidden).toEqual([...before, "fresh"]);
    for (const menuModels of [[next], [hides]])
      expect(() => parseSettings({ ...base, menuModels })).not.toThrow();
  });

  test("a list at the longest the settings hold makes room for the models listed now", () => {
    const gone = Array.from({ length: 4_500 }, (_, at) => `gone${String(at)}`);
    const listed = Array.from({ length: 500 }, (_, at) => `m${String(at)}`);
    const now = [...listed.slice(0, 499), "fresh"];
    const hidden = [...gone, ...listed.slice(1), "other"];
    const entry = { source: "pi", hidden, order: [...gone, ...listed] } as const;
    const next = withMove(entry, now, { id: "fresh", step: -1 });
    expect(next.order).toHaveLength(5_000);
    expect(next.order.slice(-3)).toEqual(["fresh", "m499", "m498"]);
    // The choice that was made first goes, as the provider has not listed that model for longest.
    expect(next.order[0]).toBe("gone1");
    const hides = withModel(entry, [...now, "one more"], { id: "fresh", shown: false });
    expect(hides.hidden).toHaveLength(5_000);
    expect(hides.hidden[0]).toBe("gone1");
    expect(hides.hidden.at(-1)).toBe("fresh");
    const base = { language: "en", appearance: "light" };
    for (const menuModels of [[next], [hides]])
      expect(() => parseSettings({ ...base, menuModels })).not.toThrow();
  });

  test("the settings refuse a provider or a model id the menu cannot have", () => {
    const base = { language: "en", appearance: "light" };
    expect(parseSettings({ ...base, menuModels: [pi] }).menuModels).toEqual([pi]);
    for (const wrong of [
      { ...pi, source: "other" },
      { ...pi, hidden: ["two\nlines"] },
      { ...pi, hidden: [""] },
      { ...pi, order: Array.from({ length: 5_001 }, (_, at) => `m${String(at)}`) },
    ])
      expect(() => parseSettings({ ...base, menuModels: [wrong] })).toThrow();
  });
});
