// A planted third language works from its JSON message file alone with no fallback to English,
// and every non-separator menu item gets its label from the message file (AGENTS.md rule 23;
// CHECKS.md "Every word from a message file").
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createInstance } from "i18next";
import { menuTemplate } from "../../src/main/menu.ts";

const LOCALES = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "locales");
const MARKER = "[fr] ";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Builds a third-language catalog from English by marking every leaf string while keeping placeholders. */
function plantCatalog(source: unknown): unknown {
  if (typeof source === "string") return `${MARKER}${source}`;
  if (!isRecord(source)) return source;
  return Object.fromEntries(
    Object.entries(source).map(([key, value]) => [key, plantCatalog(value)]),
  );
}

/** Collects every leaf key and English message from the catalog. */
function collectLeaves(source: unknown, prefix = ""): [string, string][] {
  if (typeof source === "string") return [[prefix, source]];
  if (!isRecord(source)) return [];
  return Object.entries(source).flatMap(([key, value]) =>
    collectLeaves(value, prefix === "" ? key : `${prefix}.${key}`),
  );
}

/** Sample values for every `{{name}}` interpolation in a message. */
function sampleValues(message: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const match of message.matchAll(/\{\{\s*([^}\s]+)\s*\}\}/g)) {
    const name = match[1];
    if (name !== undefined) values[name] = `SAMPLE_${name}`;
  }
  return values;
}

void test("every key and non-separator menu item resolves from a planted third language file alone", async () => {
  const english: unknown = JSON.parse(readFileSync(join(LOCALES, "en", "app.json"), "utf8"));
  const planted = plantCatalog(english);
  const leaves = collectLeaves(english);
  assert.ok(leaves.length > 0);

  const instance = createInstance();
  await instance.init({
    resources: { fr: { app: isRecord(planted) ? planted : {} } },
    lng: "fr",
    ns: ["app"],
    defaultNS: "app",
    fallbackLng: false,
    interpolation: { escapeValue: false },
  });

  for (const [key, englishText] of leaves) {
    const values = sampleValues(englishText);
    const rendered = instance.t(key, { ...values, defaultValue: "" });
    assert.ok(
      rendered.startsWith(MARKER),
      `key "${key}" did not come from the planted third language: "${rendered}"`,
    );
    for (const [name, sample] of Object.entries(values)) {
      assert.ok(
        rendered.includes(sample),
        `key "${key}" dropped placeholder "${name}" in "${rendered}"`,
      );
    }
  }

  for (const platform of ["darwin", "win32"] as const) {
    const items = menuTemplate(instance.t, platform);
    const all = items.flatMap((item) => [
      item,
      ...(Array.isArray(item.submenu) ? item.submenu : []),
    ]);
    const labeled = all.filter((item) => item.type !== "separator");
    assert.ok(labeled.length > 0);
    for (const item of labeled) {
      const { label } = item;
      if (typeof label !== "string") {
        assert.fail(`menu item (role=${String(item.role)}) on ${platform} has no explicit label`);
      }
      assert.ok(
        label.startsWith(MARKER),
        `menu label "${label}" on ${platform} bypassed message file`,
      );
    }
  }
});
