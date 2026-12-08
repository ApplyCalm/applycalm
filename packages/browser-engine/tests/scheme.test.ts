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
  ],
};

void test("the light scheme Playwright tells a page goes to the tab empty, and nothing else changes", () => {
  assert.deepEqual(paramsToTab("Emulation.setEmulatedMedia", FROM_PLAYWRIGHT), {
    media: "",
    features: [
      { name: "prefers-color-scheme", value: "" },
      { name: "prefers-reduced-motion", value: "no-preference" },
    ],
  });
  assert.deepEqual(
    paramsToTab("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-color-scheme", value: "dark" }],
    }),
    { features: [{ name: "prefers-color-scheme", value: "" }] },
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
