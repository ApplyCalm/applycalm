import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { DECODER_SOURCES } from "../../scripts/decoder-sources.ts";
import { bundledNotices, writeNotices } from "../../scripts/notices.ts";
import { tempFolder } from "../temp-folder.ts";

const desktop = join(dirname(fileURLToPath(import.meta.url)), "../..");

/** Writes a made-up package at `folder`. */
function addPackage(folder: string, manifest: object, files: Readonly<Record<string, string>>) {
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "package.json"), JSON.stringify(manifest));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text);
}

void test("the notices name what a dependency depends on, and this project's own packages not", () => {
  const root = tempFolder("notices");
  const own = { name: "@applycalm/example", version: "1.0.0", dependencies: { outer: "1.0.0" } };
  addPackage(root, own, {});
  const outer = { name: "outer", version: "1.0.0", license: "MIT", dependencies: { inner: "2" } };
  addPackage(join(root, "node_modules/outer"), outer, { LICENSE: "Outer's terms" });
  const inner = { name: "inner", version: "2.0.0", license: "ISC" };
  const readme = "# inner\n\n## License\n\nInner's terms\n";
  addPackage(join(root, "node_modules/inner"), inner, { "README.md": readme });
  assert.deepEqual(bundledNotices(root, []), [
    { name: "inner", version: "2.0.0", license: "ISC", text: "Inner's terms" },
    { name: "outer", version: "1.0.0", license: "MIT", text: "Outer's terms" },
  ]);
});

void test("a package with no licence text stops the build", () => {
  const root = tempFolder("notices");
  addPackage(root, { name: "bare", version: "1.0.0", license: "MIT" }, {});
  assert.throws(() => bundledNotices(root, []), /bare/);
});

void test("a licence file with no words in it is none", () => {
  const root = tempFolder("notices");
  const manifest = { name: "blank", version: "1.0.0", license: "MIT" };
  addPackage(root, manifest, { LICENSE: " \n", "README.md": "# blank\n\n## License\n\nTerms\n" });
  assert.equal(bundledNotices(root, [])[0]?.text, "Terms");
  addPackage(root, manifest, { "README.md": "# blank\n\n## License\n\n" });
  assert.throws(() => bundledNotices(root, []), /blank ships no licence text/);
  // Another file of the package still has its terms.
  addPackage(root, manifest, { NOTICE: "Its notice" });
  assert.equal(bundledNotices(root, [])[0]?.text, "Its notice");
});

void test("the app's licences cover its photo decoder, its fonts and its browser driver", () => {
  const root = tempFolder("notices");
  writeNotices(root);
  const read = (name: string) => readFileSync(join(root, name), "utf8");
  const notices = read("THIRD-PARTY-NOTICES.txt");
  for (const name of ["heic-to 1.6.7", "@fontsource/ibm-plex-sans ", "playwright-core "])
    assert.ok(notices.includes(`\n${name}`), name);
  // Part of electron-updater, and its package holds no licence file.
  assert.match(
    notices,
    /\nlazy-val .+\(MIT\)\s+MIT License\s+Copyright \(c\) Vladimir.+\s+Permission/,
  );
  assert.match(read("LGPL-3.0.txt"), /GNU LESSER GENERAL PUBLIC LICENSE\s+Version 3/);
  assert.match(read("GPL-3.0.txt"), /GNU GENERAL PUBLIC LICENSE\s+Version 3/);
  assert.match(read("LICENSE.txt"), /MIT License/);
});

void test("the source offer names the versions the app bundles", () => {
  const offer = readFileSync(join(desktop, "packaging/photo-decoder.txt"), "utf8");
  for (const { url } of DECODER_SOURCES) assert.ok(offer.includes(url), url);
  const offered = new Map(
    DECODER_SOURCES.map(({ url }) => {
      const [, name = "", version = ""] =
        /([a-z\d-]+)-(\d[\d.]*)\.(?:tgz|tar\.gz)$/.exec(url) ?? [];
      return [name, version] as const;
    }),
  );
  assert.deepEqual([...offered.keys()], ["heic-to", "libheif", "libde265"]);
  const heicTo = join(desktop, "node_modules/heic-to");
  const manifest = readFileSync(join(heicTo, "package.json"), "utf8");
  assert.ok(manifest.includes(`"version": "${offered.get("heic-to") ?? ""}"`));
  const decoder = readFileSync(join(heicTo, "src/lib/libheif-without-unsafe-eval.js"), "utf8");
  for (const name of ["libheif", "libde265"])
    assert.ok(decoder.includes(offered.get(name) ?? "no version"), name);
});
