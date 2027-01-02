// The lock screen's status on a phone that has none. Bun cannot read React Native's own files, so
// the test plays the part of it that this file uses, as it is on Android.
import { equal } from "node:assert/strict";
import { test } from "node:test";
import { mock } from "bun:test";

void test("an app on Android starts, and has no such status", async () => {
  await mock.module("react-native", () => ({
    Platform: { OS: "android" },
    DynamicColorIOS: () => {
      throw new Error("DynamicColorIOS is not available on this platform.");
    },
  }));
  await mock.module("expo-localization", () => ({ getLocales: () => [] }));
  const { iPhone } = await import("../../src/native/live-activity.ts");
  equal(iPhone, undefined);
});
