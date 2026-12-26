// The hue of each section's icon in Settings.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import en from "../../../locales/en/app.json" with { type: "json" };
import { SECTIONS, sectionItems } from "../../../src/renderer/settings/sections.ts";

const i18n = createInstance();
await i18n.init({ lng: "en", ns: ["app"], defaultNS: "app", resources: { en: { app: en } } });

void test("each section of Settings has an icon in a hue its neighbours don't have", () => {
  const items = sectionItems(i18n.t, "#/");
  assert.deepEqual(
    items.map(({ id }) => id),
    SECTIONS,
  );
  for (const [at, item] of items.entries()) assert.notEqual(item.hue, items[at + 1]?.hue, item.id);
});
