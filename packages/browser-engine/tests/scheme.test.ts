// The colour scheme a tab's pages are told (ARCHITECTURE §4.5). The relay on a real tab is tested
// in apps/desktop/tests/e2e/tab-scheme.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { paramsToTab } from "../src/scheme.ts";

// What Playwright sends as a page or a frame starts, with the defaults of a connection over CDP.
const FROM_PLAYWRIGHT = {
  media: "",
  features: [
    { name: "prefers-color-scheme", value: "light" },
    { name: "prefers-reduced-motion", value: "no-preference" },
    { name: "forced-colors", value: "none" },
    { name: "prefers-contrast", value: "no-preference" },
  ],
};
const OTHERS = FROM_PLAYWRIGHT.features.slice(1);
const scheme = (value: unknown) => ({ name: "prefers-color-scheme", value });

void test("the light scheme Playwright tells a page goes to the tab empty, and nothing else changes", () => {
  assert.deepEqual(paramsToTab("Emulation.setEmulatedMedia", FROM_PLAYWRIGHT), {
    media: "",
    features: [{ name: "prefers-color-scheme", value: "" }, ...OTHERS],
  });
  assert.deepEqual(
    paramsToTab("Emulation.setEmulatedMedia", { ...FROM_PLAYWRIGHT, media: "print" }),
    { media: "print", features: [{ name: "prefers-color-scheme", value: "" }, ...OTHERS] },
  );
  assert.deepEqual(
    paramsToTab("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-color-scheme", value: "dark" }],
    }),
    { features: [{ name: "prefers-color-scheme", value: "" }] },
  );
});

void test("a field the relay does not know goes to the tab with the rest", () => {
  const sent = {
    media: "",
    later: { any: 1 },
    features: [
      { name: "prefers-color-scheme", value: "light", later: true },
      { name: "forced-colors", value: "none", later: [2] },
    ],
  };
  assert.deepEqual(paramsToTab("Emulation.setEmulatedMedia", sent), {
    media: "",
    later: { any: 1 },
    features: [
      { name: "prefers-color-scheme", value: "", later: true },
      { name: "forced-colors", value: "none", later: [2] },
    ],
  });
});

void test("a scheme goes on empty whatever else the command holds", () => {
  assert.deepEqual(
    paramsToTab("Emulation.setEmulatedMedia", { media: undefined, features: [scheme("light")] }),
    { media: undefined, features: [scheme("")] },
  );
  assert.deepEqual(
    paramsToTab("Emulation.setEmulatedMedia", { media: 7, features: [scheme(1), { name: 2 }] }),
    { media: 7, features: [scheme(""), { name: 2 }] },
  );
});

void test("a media command with no features, and any other command, go to the tab as sent", () => {
  assert.deepEqual(paramsToTab("Emulation.setEmulatedMedia", { media: "print" }), {
    media: "print",
  });
  assert.deepEqual(paramsToTab("Emulation.setEmulatedMedia", {}), {});
  assert.deepEqual(paramsToTab("Runtime.evaluate", FROM_PLAYWRIGHT), FROM_PLAYWRIGHT);
  assert.deepEqual(paramsToTab("Page.enable", undefined), {});
});

void test("every scheme of a command goes on empty, wherever it stands in the list", () => {
  const [motion, forced] = OTHERS;
  assert.deepEqual(
    paramsToTab("Emulation.setEmulatedMedia", {
      features: [motion, scheme("light"), forced, scheme("dark")],
    }),
    { features: [motion, scheme(""), forced, scheme("")] },
  );
});

void test("a media command with no parameters goes to the tab with none", () => {
  assert.deepEqual(paramsToTab("Emulation.setEmulatedMedia", undefined), {});
  assert.deepEqual(paramsToTab("Emulation.setEmulatedMedia", null), {});
});

void test("a field named as an object's prototype passes as any other field does", () => {
  // JSON gives such a name as a field of the object's own, which a plain copy would lose.
  const sent: unknown = JSON.parse(
    '{"__proto__":{"later":1},"features":[{"__proto__":{"name":"prefers-color-scheme","value":"light"}},{"name":"prefers-color-scheme","value":"light","__proto__":{"later":2}}]}',
  );
  const expected: unknown = JSON.parse(
    '{"__proto__":{"later":1},"features":[{"__proto__":{"name":"prefers-color-scheme","value":"light"}},{"name":"prefers-color-scheme","value":"","__proto__":{"later":2}}]}',
  );
  assert.deepEqual(paramsToTab("Emulation.setEmulatedMedia", sent), expected);
});

void test("a tab with a look of its own is told that look in place of Playwright's scheme", () => {
  assert.deepEqual(paramsToTab("Emulation.setEmulatedMedia", FROM_PLAYWRIGHT, "dark"), {
    media: "",
    features: [scheme("dark"), ...OTHERS],
  });
  assert.deepEqual(paramsToTab("Runtime.evaluate", FROM_PLAYWRIGHT, "dark"), FROM_PLAYWRIGHT);
});
