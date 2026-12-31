// The phone will load these files too, so what they import must run there: effect and one another,
// and nothing of Node, Electron or the database. They also write to no log.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const folder = new URL("../../src/phone-link/", import.meta.url);
/** What the phone starts from. */
const ENTRIES = [
  "link.ts",
  "messages.ts",
  "job.ts",
  "invite.ts",
  "crypto.ts",
  "notices.ts",
  "lock-screen.ts",
];

void test("the files the phone shares import only effect and one another, and log nothing", () => {
  const files = new Set(ENTRIES);
  for (const file of files) {
    const text = readFileSync(fileURLToPath(new URL(file, folder)), "utf8");
    const imports = [...text.matchAll(/^(?:import|\} from|export .* from) .*?"([^"]+)";$/gm)];
    for (const [, from = ""] of [...imports, ...text.matchAll(/ from "([^"]+)";$/gm)]) {
      if (from === "effect") continue;
      assert.match(from, /^\.\/[\w-]+\.ts$/, `${file} imports ${from}`);
      files.add(from.slice(2));
    }
    assert.doesNotMatch(text, /\b(?:Buffer|process|require|console|Effect\.log\w*)\b/, file);
  }
  assert(files.has("noise.ts") && !files.has("node-crypto.ts") && !files.has("codes.ts"));
});
