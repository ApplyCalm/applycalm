import assert from "node:assert/strict";
import { test } from "node:test";
import { choicesOf } from "../../src/shared/choices.ts";

void test("with nothing chosen, the app looks and asks as it did before the choices", () => {
  assert.deepEqual(choicesOf({ language: "en", appearance: "system" }), {
    theme: "paper",
    textSize: "standard",
    contrast: "standard",
    motion: "system",
    timeFormat: "language",
    sendKey: "enter",
    whileWorking: "now",
    announcements: "status",
    askBeforeArchive: true,
    askBeforeForget: true,
    agentsAtOnce: 2,
    stepMode: "fill",
    looksAtOthers: false,
    recordTab: false,
    floatTab: true,
    background: "balanced",
    toolVersions: true,
    runsWithoutWindow: false,
    countsUse: false,
    followUpAfterDays: 7,
    traceAddress: "",
  });
});

void test("a choice made takes the place of its default, and leaves the rest", () => {
  const chosen = choicesOf({ language: "en", appearance: "dark", askBeforeArchive: false });
  assert.equal(chosen.askBeforeArchive, false);
  assert.equal(chosen.askBeforeForget, true);
  assert.equal("appearance" in chosen, false);
});
