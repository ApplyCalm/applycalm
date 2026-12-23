import assert from "node:assert/strict";
import { test } from "node:test";
import { isPrivateAddress, PRIVATE_RANGES } from "../../src/link/private-addresses.ts";

void test("the phone calls private addresses and itself, and nothing on the internet", () => {
  for (const near of [
    "10.0.0.1",
    "10.255.255.255",
    "172.16.0.1",
    "172.31.255.254",
    "192.168.1.20",
    "127.0.0.1",
  ])
    assert.equal(isPrivateAddress(near), true, near);
  for (const other of [
    "9.255.255.255",
    "11.0.0.1",
    "172.15.255.255",
    "172.32.0.1",
    "192.167.1.1",
    "192.169.1.1",
    "8.8.8.8",
    "169.254.1.1",
    "::1",
    "fe80::1",
    "::ffff:10.0.0.1",
  ])
    assert.equal(isPrivateAddress(other), false, other);
});

void test("an address written so that two programs could read it differently is refused", () => {
  for (const odd of [
    "010.0.0.1",
    "10.1",
    "10.0.0.256",
    "10.0.0.1.",
    "10.0.0.1:80",
    " 10.0.0.1",
    "",
  ])
    assert.equal(isPrivateAddress(odd), false, odd);
});

void test("the ranges are the ones the app asks iOS to allow", () => {
  assert.deepEqual(PRIVATE_RANGES, [
    "10.0.0.0/8",
    "172.16.0.0/12",
    "192.168.0.0/16",
    "127.0.0.0/8",
  ]);
});
