// The addresses a phone may reach this computer at. Every address here is from a private or a
// documentation range.
import assert from "node:assert/strict";
import type { NetworkInterfaceInfo } from "node:os";
import { test } from "node:test";
import { isNearby, isPrivateAddress, phoneAddresses } from "../../src/main/phone-addresses.ts";

const on = (address: string, mac = "02:00:00:00:00:01", internal = false): NetworkInterfaceInfo =>
  address.includes(":")
    ? { address, mac, internal, family: "IPv6", netmask: "ffff::", cidr: null, scopeid: 0 }
    : { address, mac, internal, family: "IPv4", netmask: "255.255.255.0", cidr: null };

void test("only the private addresses of a home or office network are used", () => {
  const found = phoneAddresses({
    lo0: [on("127.0.0.1", "00:00:00:00:00:00", true), on("::1", "00:00:00:00:00:00", true)],
    en0: [on("192.168.1.20"), on("fe80::1"), on("2001:db8::5"), on("169.254.7.7")],
    en7: [on("10.1.2.3"), on("203.0.113.9"), on("100.100.1.1"), on("172.32.0.1")],
    Ethernet: [on("172.31.255.1"), on("192.168.1.20")],
    gone: undefined,
  });
  assert.deepEqual(found, ["10.1.2.3", "172.31.255.1", "192.168.1.20"]);
});

void test("containers, virtual machines and VPN tunnels are left out", () => {
  for (const name of [
    "docker0",
    "br-0123456789ab",
    "vmnet8",
    "bridge100",
    "utun4",
    "tun0",
    "wg0",
    "vEthernet (WSL (Hyper-V firewall))",
    "Local Area Connection* 2",
  ])
    assert.deepEqual(phoneAddresses({ [name]: [on("192.168.64.1")] }), [], name);
  assert.deepEqual(phoneAddresses({ "Ethernet 2": [on("192.168.56.1", "0A:00:27:00:00:05")] }), []);
  // WireGuard names its adapter after the tunnel on Windows, and it has no hardware address.
  assert.deepEqual(phoneAddresses({ office: [on("10.8.0.5", "00:00:00:00:00:00")] }), []);
  // These carry the network itself.
  for (const name of ["br0", "bridge0", "vEthernet (External)", "wlan0", "Wi-Fi"])
    assert.deepEqual(phoneAddresses({ [name]: [on("192.168.1.9")] }), ["192.168.1.9"], name);
});

void test("no address outside the private ranges counts as private", () => {
  for (const address of ["8.8.8.8", "172.15.0.1", "172.32.0.1", "192.169.0.1", "11.0.0.1", "::1"])
    assert.equal(isPrivateAddress(address), false, address);
  assert.equal(isPrivateAddress("::ffff:192.168.1.1"), false);
  assert.equal(isPrivateAddress(""), false);
});

void test("a call from outside that a router passes on is not from nearby", () => {
  assert.ok(isNearby("192.168.1.31", "192.168.1.20"));
  assert.ok(isNearby("127.0.0.1", "127.0.0.1"));
  for (const from of ["203.0.113.9", "127.0.0.1", undefined])
    assert.equal(isNearby(from, "192.168.1.20"), false, from);
});
