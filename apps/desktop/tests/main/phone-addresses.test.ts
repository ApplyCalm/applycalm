// The addresses a phone may reach this computer at. Every address here is from a private or a
// documentation range.
import assert from "node:assert/strict";
import type { NetworkInterfaceInfo } from "node:os";
import { test } from "node:test";
import {
  isNearby,
  isPrivateAddress,
  isTailscaleAddress,
  phoneAddresses,
} from "../../src/main/phone-addresses.ts";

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

const NO_HARDWARE = "00:00:00:00:00:00";
const TAILSCALE_4 = "100.101.102.103";
const TAILSCALE_6 = "fd7a:115c:a1e0::1234:5678";

void test("Tailscale's own addresses come after the private ones", () => {
  const home = { "Wi-Fi": [on("192.168.1.20")] };
  // macOS gives every tunnel a name like this, so its IPv6 address says whose it is.
  for (const name of ["utun4", "tailscale0", "Tailscale", "tun0"])
    assert.deepEqual(
      phoneAddresses({
        [name]: [on("fe80::1", NO_HARDWARE), on(TAILSCALE_6, NO_HARDWARE), on(TAILSCALE_4)],
        ...home,
      }),
      ["192.168.1.20", TAILSCALE_4, TAILSCALE_6],
      name,
    );
  // A tailnet can be without IPv6.
  for (const name of ["tailscale0", "Tailscale"])
    assert.deepEqual(phoneAddresses({ [name]: [on(TAILSCALE_4, NO_HARDWARE)] }), [TAILSCALE_4]);
});

void test("an address in Tailscale's range that is not Tailscale's is never used", () => {
  // A mobile network, a home behind one, and another VPN hand out the same range.
  for (const name of ["en0", "wwan0", "Cellular", "pdp_ip0", "utun4", "wg0", "tailscale-lan"])
    assert.deepEqual(phoneAddresses({ [name]: [on("100.72.1.9"), on("fe80::1")] }), [], name);
  // Another network's own IPv6 range beside it changes nothing.
  assert.deepEqual(phoneAddresses({ en0: [on("100.72.1.9"), on("fd00:1234::1")] }), []);
  // A stopped Tailscale keeps its interface on Linux.
  assert.deepEqual(phoneAddresses({ tailscale0: [on("fe80::1", NO_HARDWARE)] }), []);
  // Only Tailscale's ranges are used of its interface.
  assert.deepEqual(
    phoneAddresses({ tailscale0: [on("203.0.113.9"), on("10.9.9.9"), on(TAILSCALE_4)] }),
    [TAILSCALE_4],
  );
});

void test("many networks leave room for Tailscale's addresses", () => {
  const networks = Array.from({ length: 20 }, (_, count) => on(`10.0.${count + 10}.1`));
  const found = phoneAddresses({ en0: networks, utun4: [on(TAILSCALE_4), on(TAILSCALE_6)] });
  assert.equal(found.length, 16);
  assert.deepEqual(found.slice(14), [TAILSCALE_4, TAILSCALE_6]);
  assert.ok(found.slice(0, 14).every(isPrivateAddress));
});

void test("Tailscale's ranges end where they end", () => {
  for (const address of ["100.64.0.0", "100.127.255.255", "fd7a:115c:a1e0::", TAILSCALE_6])
    assert.ok(isTailscaleAddress(address), address);
  for (const address of ["100.63.255.255", "100.128.0.0", "fd7a:115c:a1e1::1", "fd7a::1", ""])
    assert.equal(isTailscaleAddress(address), false, address);
});

void test("only a caller on Tailscale is met at Tailscale's address, and nowhere else", () => {
  for (const at of [TAILSCALE_4, TAILSCALE_6]) {
    for (const from of ["100.64.0.7", "fd7a:115c:a1e0::9", at]) assert.ok(isNearby(from, at), from);
    for (const from of ["192.168.1.31", "203.0.113.9", "2001:db8::5", undefined])
      assert.equal(isNearby(from, at), false, from);
  }
  // A mobile network's neighbours hold such addresses too.
  assert.equal(isNearby("100.64.0.7", "192.168.1.20"), false);
});
