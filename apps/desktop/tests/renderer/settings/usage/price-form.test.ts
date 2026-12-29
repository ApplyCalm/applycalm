// The prices typed for a model, as T3 Code's custom model prices read them.
import assert from "node:assert/strict";
import { test } from "node:test";
import ar from "../../../../locales/ar/app.json" with { type: "json" };
import en from "../../../../locales/en/app.json" with { type: "json" };
import {
  changedDraft,
  draftOf,
  heldDrafts,
  keepPrice,
  readPrices,
  typedOf,
} from "../../../../src/renderer/settings/usage/price-form.ts";

const typed = (input: string, output: string, cacheRead = "", cacheWrite = "") =>
  readPrices({ input, output, cacheRead, cacheWrite });

void test("a cache price left empty takes the price of the input, and a zero stays free", () => {
  assert.deepEqual(typed("2.5", "10"), {
    input: 2.5,
    output: 10,
    cacheRead: 2.5,
    cacheWrite: 2.5,
  });
  assert.deepEqual(typed("2.5", "10", "0", ".25"), {
    input: 2.5,
    output: 10,
    cacheRead: 0,
    cacheWrite: 0.25,
  });
});

void test("Arabic digits and a decimal comma are read", () => {
  assert.deepEqual(typed("٢٫٥", " 1,75 "), {
    input: 2.5,
    output: 1.75,
    cacheRead: 2.5,
    cacheWrite: 2.5,
  });
});

void test("a field that holds no price is named, and an empty one where a price is needed", () => {
  assert.deepEqual(typed("", ""), { wrong: ["input", "output"] });
  assert.deepEqual(typed("2", "-1", "free", "1e3"), {
    wrong: ["output", "cacheRead", "cacheWrite"],
  });
  assert.deepEqual(typed("100001", "1.2.3"), { wrong: ["input", "output"] });
});

void test("a comma that can part thousands is no price, so none is saved a thousand times too low", () => {
  assert.deepEqual(typed("100,000", "2,500", "١٠٠,٠٠٠"), {
    wrong: ["input", "output", "cacheRead"],
  });
  assert.deepEqual(typed("2,50", "٢٫٥٠", "0,125", "٢٫٥٠٠"), {
    input: 2.5,
    output: 2.5,
    cacheRead: 0.125,
    cacheWrite: 2.5,
  });
});

void test("the most a price can be is read as the hint writes it", () => {
  for (const { usage } of [en, ar]) {
    const [most = ""] = /\d[\d,.]*(?=[,،] )/u.exec(usage.price.wrong) ?? [];
    assert.deepEqual(typed(most, "1"), {
      input: 100_000,
      output: 1,
      cacheRead: 100_000,
      cacheWrite: 100_000,
    });
  }
});

void test("a price that was set fills the form, and none leaves it empty", () => {
  const price = { input: 1.25, output: 10, cacheRead: 0, cacheWrite: 1.25 };
  assert.deepEqual(readPrices(typedOf(price)), price);
  assert.deepEqual(typedOf(undefined), { input: "", output: "", cacheRead: "", cacheWrite: "" });
});

void test("a small price is shown as a person writes it, so it can be saved again", () => {
  const small = { input: 0.0000001, output: 10, cacheRead: 0.00000025, cacheWrite: 0 };
  const shown = typedOf(small);
  assert.deepEqual(shown, {
    input: "0.0000001",
    output: "10",
    cacheRead: "0.00000025",
    cacheWrite: "0",
  });
  assert.deepEqual(readPrices(shown), small);
  const least = { ...small, input: 1.5e-120 };
  assert.deepEqual(readPrices(typedOf(least)), least);
});

/** An account that pays `input` dollars for what is read. */
const payer = (account: string | null, input: number) => ({
  of: { provider: "codex", account, model: "made-up" } as const,
  price: { input, output: 1, cacheRead: 1, cacheWrite: 1 },
});

void test("what is typed for one account never becomes the price of another", () => {
  const [own, second] = [payer(null, 1), payer("work", 5)];
  const drafts = changedDraft(new Map(), own, (now) => ({ typed: { ...now.typed, input: "2" } }));
  assert.equal(draftOf(drafts, second).typed.input, "5");
  assert.equal(draftOf(drafts, own).typed.input, "2", "and it waits for its own account");
});

void test("fields on the page go with what they show, though the price changes under them", () => {
  const drafts = heldDrafts(new Map(), payer(null, 1));
  const saved = payer(null, 3);
  assert.equal(heldDrafts(drafts, saved), drafts);
  const typedIn = changedDraft(drafts, saved, (now) => ({ typed: { ...now.typed, output: "5" } }));
  const { input, output } = draftOf(typedIn, saved).typed;
  assert.deepEqual([input, output], ["1", "5"]);
});

/** A dialog that shows one price until it is closed or changed, and what it was told. */
const dialog = () => {
  const seen: string[] = [];
  const now = { same: true };
  const parts = {
    isSame: () => now.same,
    close: () => void seen.push("closed"),
    failed: (failed: boolean) => void seen.push(failed ? "failed" : "goes"),
  };
  return { seen, parts, now };
};

void test("a price kept closes its dialog, but none that was closed or changed meanwhile", async (t) => {
  t.mock.method(console, "error", () => undefined);
  const [changed, open, refused] = [dialog(), dialog(), dialog()];
  const saved = Promise.withResolvers<void>();
  const late = keepPrice(() => saved.promise, changed.parts);
  changed.now.same = false;
  saved.resolve();
  await late;
  await keepPrice(() => Promise.resolve(), open.parts);
  await keepPrice(() => Promise.reject(new Error("Cannot save")), refused.parts);
  assert.deepEqual(
    [changed.seen, open.seen, refused.seen],
    [["goes"], ["goes", "closed"], ["goes", "failed"]],
  );
});
