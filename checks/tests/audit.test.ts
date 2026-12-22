import assert from "node:assert/strict";
import { test } from "node:test";
import { plistException } from "../audit.ts";

const xml = [
  "plist@3.1.0",
  "",
  {},
  "sha512-uysumyrvkUX0rX/dEVqt8gC3sTBzd4zoWfLeS29nb53imdaXVvLINYXTI2GNqzaMuvacNx4uJQ8+b3zXR0pkgQ==",
];
const changed = ["plist@5.0.0", "", {}, "other"];

void test("only the verified XML parser gets the binary parser exception", () => {
  assert.deepEqual(plistException({ packages: { plist: xml } }), ["--ignore=GHSA-rwwr-mcmf-whxp"]);
  assert.deepEqual(plistException({ packages: { plist: changed } }), []);
  assert.deepEqual(plistException({ packages: { plist: xml.with(3, "other") } }), []);
  assert.deepEqual(
    plistException({
      packages: { plist: xml },
      patchedDependencies: { "plist@3.1.0": "patches/plist.patch" },
    }),
    [],
  );
  assert.deepEqual(plistException({ packages: {} }), []);
  assert.deepEqual(plistException(null), []);
});

void test("another plist copy under a parent or alias keeps the advisory active", () => {
  for (const name of ["builder/plist", "alias"]) {
    assert.deepEqual(plistException({ packages: { plist: xml, [name]: changed } }), []);
  }
});
