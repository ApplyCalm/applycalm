// Layer 1 keeps the agent on the public web: no page of this computer or the person's own network.
import assert from "node:assert/strict";
import { lookup } from "node:dns/promises";
import { networkInterfaces } from "node:os";
import { test } from "node:test";
import {
  allPublic,
  allowLocalSites,
  inNetworkOf,
  judgeAddress,
  lookupFailure,
  onPublicWeb,
  publicIp,
} from "../../src/guard/public.ts";

void test("an address in a network of this computer's own interfaces is on the person's own network", () => {
  const own: ReturnType<typeof networkInterfaces> = {
    en0: [
      {
        address: "2001:db8:1234:5600::17",
        netmask: "ffff:ffff:ffff:ffff::",
        family: "IPv6",
        mac: "02:00:00:00:00:01",
        internal: false,
        cidr: "2001:db8:1234:5600::17/64",
        scopeid: 0,
      },
      {
        address: "203.0.113.165",
        netmask: "255.255.255.240",
        family: "IPv4",
        mac: "02:00:00:00:00:01",
        internal: false,
        cidr: "203.0.113.165/28",
      },
    ],
  };
  const inside = [
    "2001:db8:1234:5600::17",
    "2001:db8:1234:5600::99",
    "203.0.113.160",
    "203.0.113.175",
  ];
  for (const ip of inside) assert.equal(inNetworkOf(ip, own), true, ip);
  const outside = ["2001:db8:1234:5601::1", "203.0.113.176", "203.0.113.159", "2001:db8::1"];
  for (const ip of outside) assert.equal(inNetworkOf(ip, own), false, ip);
});

// A tunnel that names every address its own, one wider than a /8, and an address of no network.
const odd: ReturnType<typeof networkInterfaces> = {
  tun0: [
    {
      address: "10.8.0.2",
      netmask: "0.0.0.0",
      family: "IPv4",
      mac: "02:00:00:00:00:02",
      internal: false,
      cidr: "10.8.0.2/0",
    },
    {
      address: "fe80::2",
      netmask: "::",
      family: "IPv6",
      mac: "02:00:00:00:00:02",
      internal: false,
      cidr: "fe80::2/0",
      scopeid: 0,
    },
    {
      address: "100.70.0.9",
      netmask: "240.0.0.0",
      family: "IPv4",
      mac: "02:00:00:00:00:02",
      internal: false,
      cidr: "100.70.0.9/4",
    },
  ],
  tun1: [
    {
      address: "25.1.2.3",
      netmask: "255.0.0.0",
      family: "IPv4",
      mac: "02:00:00:00:00:04",
      internal: false,
      cidr: "25.1.2.3/8",
    },
    {
      address: "24.1.2.3",
      netmask: "254.0.0.0",
      family: "IPv4",
      mac: "02:00:00:00:00:04",
      internal: false,
      cidr: "24.1.2.3/7",
    },
  ],
  en1: [
    {
      address: "2001:db8:77::5",
      netmask: "ffff:0:ffff::",
      family: "IPv6",
      mac: "02:00:00:00:00:03",
      internal: false,
      cidr: null,
      scopeid: 0,
    },
    {
      address: "198.51.100.37",
      netmask: "255.255.255.0",
      family: "IPv4",
      mac: "02:00:00:00:00:03",
      internal: false,
      cidr: "198.51.100.37/24",
    },
  ],
};

void test("an interface's own address counts though its network is unknown or wider than a /8, and an IPv4 network counts by its NAT64 addresses too", () => {
  const inside = [
    "10.8.0.2",
    "64:ff9b::10.8.0.2",
    "25.9.9.9",
    "64:ff9b::25.9.9.9",
    "24.1.2.3",
    "64:ff9b::24.1.2.3",
    "fe80::2",
    "100.70.0.9",
    "2001:db8:77::5",
    "198.51.100.80",
    "64:ff9b::198.51.100.80",
    "64:ff9b::c633:6425",
  ];
  for (const ip of inside) assert.equal(inNetworkOf(ip, odd), true, ip);
  const outside = [
    "192.0.2.7",
    "24.9.9.9",
    "64:ff9b::24.9.9.9",
    "2001:db8:99::1",
    "2001:db8:77::6",
    "100.71.0.9",
    "64:ff9b::198.51.101.80",
    "64:ff9b::192.0.2.7",
  ];
  for (const ip of outside) assert.equal(inNetworkOf(ip, odd), false, ip);
});

void test("no address of this computer's own interfaces is public", () => {
  // Each is named by its interface alone, as the address is this computer's own.
  for (const [name, list] of Object.entries(networkInterfaces()))
    for (const info of list ?? [])
      assert.equal(publicIp(info.address), false, `${name} ${info.family}`);
});

void test("an IPv4 address is public unless a special-purpose or multicast block holds it", () => {
  const notPublic = [
    ["0.0.0.0", "this network"],
    ["10.20.30.40", "private use"],
    ["100.64.0.1", "shared address space"],
    ["127.0.0.1", "loopback"],
    ["127.255.255.254", "loopback"],
    ["169.254.169.254", "link local"],
    ["172.16.0.1", "private use"],
    ["172.31.255.255", "private use"],
    ["192.0.0.9", "IETF protocol assignments"],
    ["192.0.2.10", "documentation"],
    ["192.88.99.1", "6to4 relay"],
    ["192.168.1.1", "private use"],
    ["198.18.0.1", "benchmarking"],
    ["198.19.255.255", "benchmarking"],
    ["198.51.100.7", "documentation"],
    ["203.0.113.9", "documentation"],
    ["224.0.0.251", "multicast"],
    ["239.255.255.250", "multicast"],
    ["240.0.0.1", "reserved"],
    ["255.255.255.255", "limited broadcast"],
  ];
  for (const [ip, block] of notPublic) assert.equal(publicIp(ip ?? ""), false, `${ip} ${block}`);
  const near = ["1.1.1.1", "9.255.255.255", "11.0.0.0", "100.63.255.255", "100.128.0.0"];
  const nearToo = [
    "172.15.255.255",
    "172.32.0.0",
    "192.167.255.255",
    "198.20.0.0",
    "223.255.255.255",
  ];
  for (const ip of [...near, ...nearToo]) assert.equal(publicIp(ip), true, ip);
});

void test("each private block holds its last address, and so does its NAT64 form", () => {
  const last = [
    "0.255.255.255",
    "10.255.255.255",
    "100.127.255.255",
    "127.255.255.255",
    "169.254.255.255",
    "192.0.0.255",
    "192.0.2.255",
    "192.88.99.255",
    "192.168.255.255",
    "198.51.100.255",
    "203.0.113.255",
  ];
  for (const ip of last) {
    assert.equal(publicIp(ip), false, ip);
    assert.equal(publicIp(`64:ff9b::${ip}`), false, `64:ff9b::${ip}`);
  }
  const last6 = [
    "2001:1ff:ffff::1",
    "2001:db8:ffff::1",
    "2002:ffff::1",
    "3fff:fff:ffff::1",
    "64:ff9b::192.168.1.1",
  ];
  for (const ip of last6) assert.equal(publicIp(ip), false, ip);
  // The upper half of global unicast, and of NAT64's IPv4 addresses.
  for (const ip of ["3ffe::1", "64:ff9b::193.0.14.129"]) assert.equal(publicIp(ip), true, ip);
});

void test("an IPv6 address is public in global unicast alone, and a NAT64 one as its IPv4 is", () => {
  const notPublic = [
    "::",
    "::1",
    "::ffff:127.0.0.1",
    "::ffff:8.8.8.8",
    "64:ff9b::7f00:1",
    "64:ff9b::a00:1",
    "64:ff9b:1::1",
    "100::1",
    "2001::1",
    "2001:db8::1",
    "2002:7f00:1::1",
    "3fff::1",
    "5f00::1",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    "fec0::1",
    "ff02::1",
  ];
  for (const ip of notPublic) assert.equal(publicIp(ip), false, ip);
  for (const ip of ["2606:4700::1111", "2a00:1450:4001::200e", "64:ff9b::808:808", "2001:200::1"])
    assert.equal(publicIp(ip), true, ip);
  assert.equal(publicIp("example.com"), false, "a name is no address");
});

void test("an address is judged by its host, as the URL parser writes it, or by the host's name", () => {
  const judged: readonly (readonly [string, ReturnType<typeof judgeAddress>])[] = [
    ["https://93.184.215.14/jobs/12", { public: true }],
    ["http://0x7f.1/admin", { public: false }],
    ["http://2130706433/admin", { public: false }],
    ["http://[::ffff:127.0.0.1]:8080/", { public: false }],
    ["http://[0:0:0:0:0:0:0:1]/", { public: false }],
    ["http://[2606:4700::1111]/", { public: true }],
    ["blob:http://10.0.0.8/7f3c", { public: false }],
    ["blob:https://93.184.215.14/7f3c", { public: true }],
    ["https://Apply.Orchard-Lane.example./jobs", { host: "apply.orchard-lane.example." }],
    ["http://localhost:4173/", { host: "localhost" }],
    ["about:blank", { public: true }],
    ["about:srcdoc", { public: true }],
    ["data:text/html,<p>Notice</p>", { public: true }],
    // Playwright gives a frame that holds no document yet no address.
    ["", { public: true }],
    ["file:///etc/hosts", { public: false }],
    ["not an address", { public: false }],
    // Chromium's page for a frame that failed to load, and no other page of that scheme.
    ["chrome-error://chromewebdata/", { public: true }],
    ["chrome-error://orchard-lane/", { public: false }],
    // Only the web's own schemes are the public web.
    ["chrome://settings/", { public: false }],
    ["devtools://devtools/bundled/inspector.html", { public: false }],
    ["view-source:https://93.184.215.14/", { public: false }],
    ["filesystem:https://93.184.215.14/temporary/page.html", { public: false }],
    ["applycalm://app/index.html", { public: false }],
    ["ftp://93.184.215.14/", { public: false }],
    ["wss://93.184.215.14/", { public: false }],
    ["blob:file:///etc/hosts", { public: false }],
    // A blob is made by a page of the web, so its inner address is one too.
    ["blob:", { public: false }],
    // A page from no host, such as a written or a sandboxed one, makes a blob of no host too.
    ["blob:null/0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d", { public: true }],
    ["BLOB:null/0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d", { public: true }],
    ["blob:nullish.example/0b1c", { public: false }],
    ["blob:about:blank", { public: false }],
    ["blob:data:text/html,<p>Notice</p>", { public: false }],
    ["blob:chrome-error://chromewebdata/", { public: false }],
    ["blob:blob:https://93.184.215.14/7f3c", { public: false }],
    [`${"blob:".repeat(15_000)}x`, { public: false }],
  ];
  for (const [address, expected] of judged)
    assert.deepEqual(judgeAddress(address), expected, address);
});

void test("a test build's own servers pass at their exact scheme, host and port alone", () => {
  allowLocalSites(["http://127.0.0.1:4173", "http://localhost:4173"]);
  try {
    assert.deepEqual(judgeAddress("http://127.0.0.1:4173/greenhouse"), { public: true });
    assert.deepEqual(judgeAddress("http://localhost:4173/board"), { public: true });
    assert.deepEqual(judgeAddress("http://127.0.0.1:4174/greenhouse"), { public: false });
    assert.deepEqual(judgeAddress("https://127.0.0.1:4173/greenhouse"), { public: false });
    assert.deepEqual(judgeAddress("http://localhost.:4173/board"), { host: "localhost." });
  } finally {
    allowLocalSites([]);
  }
  assert.deepEqual(judgeAddress("http://127.0.0.1:4173/greenhouse"), { public: false });
});

// This computer's own resolver, which answers localhost from its hosts file with no network.
const systemResolver = async (host: string) =>
  (await lookup(host, { all: true })).map((found) => found.address);
const reaches = (...addresses: readonly string[]) =>
  onPublicWeb("https://jobs.example/apply", () => Promise.resolve(addresses));

void test("a page is on the public web only when every address its host reaches is", async () => {
  assert.equal(await onPublicWeb("http://localhost:4173/jobs", systemResolver), false);
  assert.equal(await onPublicWeb("http://8.8.8.8/jobs", systemResolver), true);
  assert.equal(await onPublicWeb("http://[::1]:4173/jobs", systemResolver), false);
  assert.equal(await onPublicWeb("about:blank", systemResolver), true);
  assert.equal(await reaches("93.184.215.14", "2606:4700::1111"), true);
  assert.equal(await reaches("93.184.215.14", "10.20.30.40"), false);
  assert.equal(await reaches(), false);
});

void test("a host is public only when it reaches some address and every one it reaches is", () => {
  assert.equal(allPublic(["93.184.215.14", "2606:4700::1111"]), true);
  assert.equal(allPublic(["93.184.215.14"]), true);
  assert.equal(allPublic(["93.184.215.14", "10.20.30.40"]), false);
  assert.equal(allPublic(["2606:4700::1111", "::1"]), false);
  assert.equal(allPublic(["0.0.0.0", "8.8.8.8"]), false);
  assert.equal(allPublic([]), false);
});

void test("a lookup's failure is Chromium's name for it, and any other error is none", () => {
  const failed = new Error("Error invoking remote method: net::ERR_NAME_NOT_RESOLVED");
  assert.equal(lookupFailure(failed), "ERR_NAME_NOT_RESOLVED");
  assert.equal(lookupFailure(new TypeError("session.resolveHost is not a function")), undefined);
  assert.equal(lookupFailure("net::ERR_NAME_NOT_RESOLVED"), undefined);
});
