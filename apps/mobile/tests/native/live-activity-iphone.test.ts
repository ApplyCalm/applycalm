// What an iPhone hands over for the lock screen's drawing, beside the words. Bun cannot read React
// Native's own files, so the test plays the parts of the phone that this file uses.
import { equal } from "node:assert/strict";
import { test } from "node:test";
import { mock } from "bun:test";

void test("an iPhone in Arabic says that it turns the place beside the camera around", async () => {
  await mock.module("react-native", () => ({
    Platform: { OS: "ios", isPad: false },
    DynamicColorIOS: (colours: object) => ({ dynamic: colours }),
  }));
  await mock.module("expo-localization", () => ({
    getLocales: () => [{ languageTag: "ar-AE", textDirection: "rtl" }],
  }));
  const { iPhone } = await import("../../src/native/live-activity.ts");
  equal(iPhone?.looks["turned"], true);
});
