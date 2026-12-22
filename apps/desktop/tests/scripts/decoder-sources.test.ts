import assert from "node:assert/strict";
import { test } from "node:test";
import { checkSource } from "../../scripts/decoder-sources.ts";

const BYTES = new TextEncoder().encode("abc");
const SHA256 = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

void test("a source archive is kept only when it is the one that was reviewed", () => {
  assert.doesNotThrow(() => checkSource("example.tgz", BYTES, SHA256));
  assert.throws(() => checkSource("example.tgz", BYTES.slice(1), SHA256), /example\.tgz/);
});
