import assert from "node:assert/strict";
import { test } from "node:test";
import ar from "../locales/ar/app.json" with { type: "json" };
import en from "../locales/en/app.json" with { type: "json" };
import { SYSTEM_WORDS } from "../src/native-text.ts";

void test("the phone's own questions have their words in every language", () => {
  assert.deepEqual(
    SYSTEM_WORDS.map(({ language }) => language),
    ["en", "ar"],
  );
  const [english, arabic] = SYSTEM_WORDS;
  assert.deepEqual(english?.words, {
    NSCameraUsageDescription: en.native.camera,
    NSLocalNetworkUsageDescription: en.native.network,
  });
  assert.deepEqual(arabic?.words, {
    NSCameraUsageDescription: ar.native.camera,
    NSLocalNetworkUsageDescription: ar.native.network,
  });
  for (const text of Object.values(arabic?.words ?? {})) assert.match(text, /\p{Script=Arabic}/u);
});
