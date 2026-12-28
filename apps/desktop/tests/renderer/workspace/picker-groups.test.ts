import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import en from "../../../locales/en/app.json" with { type: "json" };
import { CODEX } from "../../../src/renderer/preview/data/providers.ts";
import { accountRows, codexRows } from "../../../src/renderer/workspace/picker-groups.ts";
import type { Source } from "../../../src/renderer/workspace/picker-models.ts";

const i18n = createInstance();
await i18n.init({ lng: "en", resources: { en: { app: en } }, ns: ["app"], defaultNS: "app" });
const t = i18n.getFixedT("en");
const ONLY = { model: null, only: true };
const valuesOf = (rows: readonly { readonly value: string }[]) => rows.map(({ value }) => value);

void test("Codex's own model has one row, its own in the list", () => {
  const rows = codexRows(t, CODEX, ONLY);
  assert.deepEqual(valuesOf(rows), valuesOf(CODEX.models.map(({ id }) => ({ value: id }))));
  assert.deepEqual(valuesOf(rows.filter(({ own }) => own)), [CODEX.ownModel]);
});

void test("an own model the list lacks, or a list that was not read, keeps the row of Codex's default", () => {
  const [first] = codexRows(t, { ...CODEX, ownModel: "made-up-model" }, ONLY);
  assert.deepEqual(first, {
    value: "",
    label: t("settings.providers.modelDefaultNamed", { model: "made-up-model" }),
  });
  assert.deepEqual(codexRows(t, "failed", ONLY), [
    { value: "", label: t("settings.providers.modelDefault") },
  ]);
  // Beside a row for each account it would say the same thing twice.
  assert.deepEqual(codexRows(t, "failed", { model: null, only: false }), []);
  assert.deepEqual(codexRows(t, "loading", ONLY), []);
});

void test("Codex accounts are offered once there are two to choose from", () => {
  const own: Source = { id: "codex", name: "Codex", kind: "model" };
  const work: Source = { id: "codex-1a2b3c4d", name: "Work", kind: "model" };
  const claude: Source = { id: "claude", name: "Claude Code", kind: "cli" };
  assert.deepEqual(accountRows([own, claude]), []);
  assert.deepEqual(valuesOf(accountRows([own, claude, work])), [own.id, work.id]);
});
