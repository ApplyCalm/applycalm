import assert from "node:assert/strict";
import { test } from "node:test";
import { writeInvite } from "../../src/phone-link/invite.ts";
import { Redacted } from "effect";
import { readCode } from "../../src/phone-side/code.ts";
import { nodeCrypto } from "../../src/phone-link/node-crypto.ts";

const invite = {
  hosts: ["192.168.1.20"],
  port: 47_100,
  key: nodeCrypto.newKeyPair().publicKey,
  code: Redacted.make("AAAAAAAAAAAAAAAAAAAAAA"),
};

void test("a code is read with the spaces and lines a paste brings", () => {
  const read = readCode(`\n  ${writeInvite(invite)} \n`);
  assert.deepEqual(read?.hosts, invite.hosts);
  assert.equal(read?.port, invite.port);
});

void test("another QR code, half a code and a computer on the internet are no code", () => {
  const text = writeInvite(invite);
  for (const other of [
    "",
    "https://example.com/menu",
    text.slice(0, -9),
    writeInvite({ ...invite, hosts: ["203.0.113.7"] }),
  ])
    assert.equal(readCode(other), undefined);
});
