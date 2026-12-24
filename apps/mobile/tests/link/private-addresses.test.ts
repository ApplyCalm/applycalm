import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isPrivateAddress,
  isTailscaleAddress,
  PRIVATE_RANGES,
} from "../../src/link/private-addresses.ts";

void test("the phone calls private addresses and itself, and nothing on the internet", () => {
  for (const near of [
    "10.0.0.1",
    "10.255.255.255",
    "172.16.0.1",
    "172.31.255.254",
    "192.168.1.20",
    "127.0.0.1",
    // Tailscale's.
    "100.64.0.1",
    "100.127.255.254",
    "fd7a:115c:a1e0::1234:5678",
    "FD7A:115C:A1E0::1",
    "fd7a:115c:a1e0:ab12:4843:cd96:6263:9f01",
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
    "100.63.255.255",
    "100.128.0.1",
    "::1",
    "fe80::1",
    "fd00::1",
    "fd7a:115c:a1e1::1",
    "fd7a:115c::a1e0",
    "2001:db8::1",
    "::ffff:10.0.0.1",
  ])
    assert.equal(isPrivateAddress(other), false, other);
});

void test("the phone tells Tailscale's addresses from those of a home or an office", () => {
  for (const [address, tailscales] of [
    ["100.64.0.1", true],
    ["100.127.255.254", true],
    ["fd7a:115c:a1e0::1234:5678", true],
    ["100.128.0.1", false],
    ["192.168.1.20", false],
    ["10.0.0.1", false],
    ["127.0.0.1", false],
    ["fd00::1", false],
  ] as const)
    assert.equal(isTailscaleAddress(address), tailscales, address);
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
    "fd7a:115c:a1e0:1",
    "fd7a:115c:a1e0:1:2:3:4:5:6",
    "fd7a:115c:a1e0:1:2:3:4::5",
    "fd7a:115c:a1e0::1::2",
    "fd7a:115c:a1e0:::1",
    "fd7a:115c:a1e0::12345",
    "fd7a:115c:a1e0::10.0.0.1",
    "fd7a:115c:a1e0::1%en0",
    "[fd7a:115c:a1e0::1]",
  ])
    assert.equal(isPrivateAddress(odd), false, odd);
});

void test("the ranges are the ones the app asks iOS to allow", () => {
  assert.deepEqual(PRIVATE_RANGES, [
    "10.0.0.0/8",
    "172.16.0.0/12",
    "192.168.0.0/16",
    "127.0.0.0/8",
    "100.64.0.0/10",
    "fd7a:115c:a1e0::/48",
  ]);
});
