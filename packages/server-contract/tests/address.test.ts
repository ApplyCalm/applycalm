import assert from "node:assert/strict";
import { test } from "node:test";
import { addressOf } from "../src/address.ts";

void test("the address of a build is encrypted, or of the person's own network", () => {
  assert.equal(addressOf(undefined), undefined);
  assert.equal(addressOf(""), undefined);
  assert.equal(addressOf("https://server.example/"), "https://server.example");
  for (const own of [
    "http://192.168.1.20:8080",
    "http://127.0.0.1:41",
    "http://172.20.0.5:8080",
    // Tailscale gives its addresses out of 100.64.0.0/10.
    "http://100.101.102.103:8080",
  ])
    assert.equal(addressOf(own), own);
  for (const wrong of [
    "http://172.32.0.5",
    "http://100.128.0.1",
    "http://server.example",
    "http://10.example.com",
    "http://localhost.example.com",
    "ftp://server.example",
    "server.example",
  ])
    assert.throws(() => addressOf(wrong), wrong);
});
