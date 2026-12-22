// A third language works from its message file and its lines in the list of languages, with no
// fallback to English (AGENTS.md rule 23; CHECKS.md "Every word from a message file"). The test
// plants Persian in a copy of the app's source, whose own loaders then run there.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Schema } from "effect";
import { LANGUAGES } from "../../src/shared/languages.ts";
import { sampleValues } from "./third-language-samples.ts";

const DESKTOP = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const LOCALES = join(DESKTOP, "locales");
const MARKER = "[fa] ";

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

const readFindings = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      system: Schema.String,
      settings: Schema.String,
      page: Schema.Struct({ lang: Schema.String, dir: Schema.String, title: Schema.String }),
      choices: Schema.Array(Schema.Struct({ value: Schema.String, label: Schema.String })),
      words: Schema.Record(Schema.String, Schema.String),
      agent: Schema.String,
      cv: Schema.String,
      menus: Schema.Array(Schema.NullOr(Schema.String)),
    }),
  ),
);

/** `text` with `from` replaced, which it must hold once. */
function replaced(text: string, from: string, to: string): string {
  assert.equal(text.split(from).length, 2, `the list of languages holds "${from}" once`);
  return text.replace(from, to);
}

/** Plants the language in `folder`, a copy of the app's source, as a contributor would add it. */
function plant(folder: string, english: unknown): void {
  for (const part of ["src", "locales", "tests/renderer", "package.json"])
    cpSync(join(DESKTOP, part), join(folder, part), { recursive: true });
  symlinkSync(join(DESKTOP, "node_modules"), join(folder, "node_modules"), "dir");
  mkdirSync(join(folder, "locales", "fa"));
  const messages = JSON.stringify(plantCatalog(english));
  writeFileSync(join(folder, "locales", "fa", "app.json"), messages);
  const list = join(folder, "src", "shared", "languages.ts");
  const first = 'import ar from "../../locales/ar/app.json" with { type: "json" };\n';
  const edits = [
    [first, first + first.replace("ar from", "fa from").replace("/ar/", "/fa/")],
    ['["en", "ar"]', '["en", "ar", "fa"]'],
    ["{ en, ar }", "{ en, ar, fa }"],
  ] as const;
  const text = edits.reduce(
    (now, [from, to]) => replaced(now, from, to),
    readFileSync(list, "utf8"),
  );
  writeFileSync(list, text);
}

/** What the app's own loaders give in the copy with the planted language. */
function findings(english: unknown) {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-third-language-"));
  try {
    plant(folder, english);
    const probe = join(folder, "tests", "renderer", "third-language-probe.ts");
    const run = spawnSync(process.execPath, [probe], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    return readFindings(run.stdout);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

void test("a planted third language is offered, read and written in by the app's own loaders", () => {
  const english: unknown = JSON.parse(readFileSync(join(LOCALES, "en", "app.json"), "utf8"));
  const found = findings(english);
  assert.equal(found.system, "fa");
  assert.equal(found.settings, "fa");
  assert.deepEqual(found.page, { lang: "fa", dir: "rtl", title: `${MARKER}ApplyCalm` });
  assert.deepEqual(found.choices, [
    { value: "en", label: "English" },
    { value: "ar", label: "العربية" },
    { value: "fa", label: "فارسی" },
  ]);
  assert.equal(found.agent, "As the agent wrote it");
  assert.ok(found.cv.startsWith(MARKER), found.cv);
  assert.ok(found.menus.length > 0);
  for (const label of found.menus) assert.ok(label?.startsWith(MARKER), `the menu says ${label}`);
  const leaves = collectLeaves(english);
  assert.ok(leaves.length > 0);
  for (const [key, message] of leaves) {
    const said = found.words[key] ?? "";
    assert.ok(said.startsWith(MARKER), `"${key}" did not come from the planted file: "${said}"`);
    for (const sample of Object.values(sampleValues(message)))
      assert.ok(said.includes(sample), `"${key}" dropped "${sample}" in "${said}"`);
  }
});

void test("every folder of messages is a language the app offers", () => {
  const folders = readdirSync(LOCALES, { withFileTypes: true }).filter((it) => it.isDirectory());
  assert.deepEqual(folders.map(({ name }) => name).toSorted(), LANGUAGES.toSorted());
});
