// The hue of each section's icon in Settings.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import en from "../../../locales/en/app.json" with { type: "json" };
import { sectionItems } from "../../../src/renderer/settings/sections.ts";

const i18n = createInstance();
await i18n.init({ lng: "en", ns: ["app"], defaultNS: "app", resources: { en: { app: en } } });

void test("each section of Settings has an icon in a hue its neighbours don't have", () => {
  const hues = sectionItems(i18n.t, "#/").map((item) => item.hue);
  assert.ok(hues.every((hue) => typeof hue === "string"));
  assert.ok(hues.every((hue, at) => hue !== hues[at + 1]));
});
