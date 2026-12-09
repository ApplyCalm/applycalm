import assert from "node:assert/strict";
import { test } from "node:test";
import { BrowserWithHelpers, oneReach } from "../../src/main/turn-reach.ts";

void test("a turn takes the browser, or helpers, as often as it asks", () => {
  const browsing = oneReach();
  browsing("browser");
  browsing("browser");
  const helped = oneReach();
  helped("helpers");
  helped("helpers");
});

// A helper reads the profile, so a turn that opens pages starts none (ARCHITECTURE §3.6).
void test("a turn that took the browser is refused helpers, and one that took helpers the browser", () => {
  const browsing = oneReach();
  browsing("browser");
  assert.throws(() => browsing("helpers"), BrowserWithHelpers);
  const helped = oneReach();
  helped("helpers");
  assert.throws(() => helped("browser"), BrowserWithHelpers);
});
