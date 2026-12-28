import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import en from "../../../locales/en/app.json" with { type: "json" };
import { CODEX } from "../../../src/renderer/preview/data/providers.ts";
import {
  accountRows,
  besideAccounts,
  codexRows,
} from "../../../src/renderer/workspace/picker-groups.ts";
import type { CodexView } from "../../../src/renderer/settings/providers/provider-status.ts";
import type { Item, Source } from "../../../src/renderer/workspace/picker-models.ts";

const i18n = createInstance();
await i18n.init({ lng: "en", resources: { en: { app: en } }, ns: ["app"], defaultNS: "app" });
const t = i18n.getFixedT("en");
const CODEX_ITSELF: Source = { id: "codex", name: "Codex", kind: "model" };
const WORK: Source = { id: "codex-1a2b3c4d", name: "Work", kind: "model" };
const valuesOf = (rows: readonly { readonly value: string }[]) => rows.map(({ value }) => value);
const labelsOf = ({ items }: { readonly items: readonly Item[] }) =>
  items.map(({ label }) => label);
const rowsOf = (reading: CodexView, model: string | null = null, source = CODEX_ITSELF) =>
  codexRows(t, reading, { model, source });

void test("Codex's own model has one row, its own in the list", () => {
  const rows = rowsOf(CODEX);
  assert.deepEqual(valuesOf(rows), valuesOf(CODEX.models.map(({ id }) => ({ value: id }))));
  assert.deepEqual(valuesOf(rows.filter(({ own }) => own)), [CODEX.ownModel]);
});

void test("an own model the list lacks keeps the row of Codex's default", () => {
  assert.deepEqual(rowsOf({ ...CODEX, ownModel: "made-up-model" })[0], {
    value: "",
    label: t("settings.providers.modelDefaultNamed", { model: "made-up-model" }),
  });
});

void test("an account whose list was not read, or is on its way, has a row by its own name", () => {
  for (const reading of ["failed", "loading"] as const) {
    assert.deepEqual(rowsOf(reading), [{ value: "", label: "Codex", typed: false }]);
    assert.deepEqual(rowsOf(reading, null, WORK), [{ value: "", label: "Work", typed: true }]);
  }
});

void test("a model picked where no list was read leaves a row back to Codex's default", () => {
  assert.deepEqual(
    rowsOf("failed", "luna").map(({ value, label }) => [value, label]),
    [
      ["", t("settings.providers.modelDefault")],
      ["luna", "luna"],
    ],
  );
  assert.deepEqual(rowsOf("loading", "luna"), []);
});

void test("beside a row for each account, a row that only repeats its name is left out", () => {
  const itemOf = (value: string, label: string): Item => ({
    key: `${WORK.id}:${value}`,
    source: WORK,
    kind: "model",
    value,
    label,
  });
  const group = {
    id: WORK.id,
    label: "Model",
    items: [itemOf("", "Work"), itemOf("", "Codex default"), itemOf("sol", "Work")],
  };
  assert.deepEqual(labelsOf(besideAccounts(group, accountRows([CODEX_ITSELF, WORK]))), [
    "Codex default",
    "Work",
  ]);
  assert.deepEqual(labelsOf(besideAccounts(group, [])), labelsOf(group));
});

void test("Codex accounts are offered once there are two to choose from", () => {
  const claude: Source = { id: "claude", name: "Claude Code", kind: "cli" };
  assert.deepEqual(accountRows([CODEX_ITSELF, claude]), []);
  assert.deepEqual(valuesOf(accountRows([CODEX_ITSELF, claude, WORK])), [CODEX_ITSELF.id, WORK.id]);
});
