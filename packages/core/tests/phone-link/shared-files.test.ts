// The phone loads these files too, so what they import must run there: effect, the contract of
// ApplyCalm's server and one another, and nothing of Node, Electron or the database. They also write
// to no log.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const core = fileURLToPath(new URL("../../src/", import.meta.url));
const contract = fileURLToPath(new URL("../../../server-contract/src/", import.meta.url));
const phone = fileURLToPath(new URL("../../../../apps/mobile/src/", import.meta.url));
/** What runs on a phone of effect, whose other parts hold its database. */
const EFFECT = ["effect", "effect/encoding/Base64Url", "effect/encoding/Hex"];
const IMPORT = /(?:^import| from) "([^"]+)"(?: with \{[^}]*\})?;$|\bimport\("([^"]+)"\)/gm;
const importsOf = (file: string) =>
  [...readFileSync(file, "utf8").matchAll(IMPORT)].map(([, from, late = ""]) => from ?? late);
/** The file that `from` names in `file`. */
function fileOf(from: string, file: string): string {
  const [, shared] = /^@applycalm\/server-contract\/([\w-]+)$/.exec(from) ?? [];
  if (shared !== undefined) return join(contract, `${shared}.ts`);
  assert.match(from, /^\.\.?\/.*\.ts$/, `${file} imports ${from}`);
  return join(file, "..", from);
}
/** The files of packages/core that the phone app names itself. */
const named = readdirSync(phone, { recursive: true, encoding: "utf8" })
  .filter((name) => /\.tsx?$/.test(name))
  .flatMap((name) => importsOf(join(phone, name)))
  .flatMap((from) => /^@applycalm\/core\/(.+)$/.exec(from)?.slice(1) ?? [])
  .map((name) => join(core, `${name}.ts`));

void test("the files the phone shares import only what runs there, and log nothing", () => {
  const files = new Set(named);
  for (const file of files) {
    for (const from of importsOf(file)) if (!EFFECT.includes(from)) files.add(fileOf(from, file));
    const code = readFileSync(file, "utf8").replaceAll(/\/\*[^]*?\*\/|^\s*\/\/.*$/gm, "");
    assert.doesNotMatch(code, /\b(?:Buffer|process|require|console|Effect\.log\w*)\b/, file);
  }
  const has = (name: string) => files.has(join(core, name));
  assert(has("phone-link/noise.ts") && has("phone-side/phone-link.ts") && has("preferences.ts"));
  assert(!has("phone-link/node-crypto.ts") && !has("phone-link/codes.ts"));
});
