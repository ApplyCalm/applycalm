import assert from "node:assert/strict";
import { test } from "node:test";
import { Redacted } from "effect";
import type { Kept } from "../../src/phone-side/kept.ts";
import { keptAfter, keptWaiting, sameKept } from "../../src/phone-side/kept-after.ts";
import { MOST_HOSTS } from "../../src/phone-link/messages.ts";
import { nodeCrypto } from "../../src/phone-link/node-crypto.ts";

const HOME = "192.168.1.20";
const TAILSCALE = "100.101.102.103";
const place = { hosts: [HOME], port: 47_100 };
const kept: Kept = {
  ownKey: nodeCrypto.newKeyPair().privateKey,
  key: nodeCrypto.newKeyPair().publicKey,
  ...place,
};
const key = (letter: string) => Redacted.make(letter.repeat(43));
const [a, b, c, d, e] = ["a", "b", "c", "d", "e"].map(key);
assert(a !== undefined && b !== undefined && c !== undefined && d !== undefined && e !== undefined);
const letters = ({ meet }: Kept) => meet?.map((one) => Redacted.value(one)[0]).join("");

void test("a new address and name are kept, and the way over Tailscale stays", () => {
  const before = { ...kept, hosts: [HOME, TAILSCALE] };
  const said = { hosts: ["10.0.0.4"], port: 47_200, name: "Study", calls: ["getJob"], now: 7 };
  const after = keptAfter(before, said, "10.0.0.4");
  const now = { hosts: ["10.0.0.4", TAILSCALE], port: 47_200, home: "10.0.0.4", name: "Study" };
  assert.deepEqual(after, { ...kept, ...now });
  assert.equal(sameKept(before, after), false);
  assert.equal(sameKept(after, keptAfter(after, said, "10.0.0.4")), true);
});

void test("a full list of local addresses leaves space for a saved Tailscale address", () => {
  const hosts = Array.from({ length: MOST_HOSTS }, (_, i) => `10.0.0.${i + 1}`);
  const before = { ...kept, hosts: [HOME, TAILSCALE] };
  const after = keptAfter(before, { hosts, port: 47_200 });
  assert.deepEqual(after.hosts, [...hosts.slice(0, -1), TAILSCALE]);
  assert.equal(after.port, 47_200);
  // The last one is where the computer answers, so it stays.
  const [last = ""] = hosts.slice(-1);
  const there = keptAfter(before, { hosts, port: 47_200 }, last);
  assert.deepEqual(there.hosts, [last, ...hosts.slice(0, -2), TAILSCALE]);
});

void test("many saved Tailscale addresses leave space for the computer's new place", () => {
  const away = Array.from({ length: MOST_HOSTS }, (_, i) => `100.101.102.${i + 1}`);
  const after = keptAfter({ ...kept, hosts: away }, { hosts: [HOME], port: 47_200 });
  assert.equal(after.hosts[0], HOME);
  assert.equal(after.hosts.length, MOST_HOSTS);
  const near = Array.from({ length: MOST_HOSTS }, (_, i) => `10.0.0.${i + 1}`);
  const full = keptAfter({ ...kept, hosts: away }, { hosts: near, port: 47_200 });
  const half = MOST_HOSTS / 2;
  assert.deepEqual(full.hosts, [...near.slice(0, half), ...away.slice(0, half)]);
});

void test("a computer with no network of its own is looked for where it was", () => {
  const after = keptAfter(kept, { hosts: [], port: 0, name: "Study" });
  assert.deepEqual(after, { ...kept, home: HOME, name: "Study" });
});

void test("the address where the phone last reached the computer stays while it hears of others", () => {
  const office = { hosts: ["10.0.0.4", TAILSCALE], port: 47_100 };
  const atHome = keptAfter(kept, place, HOME);
  assert.equal(atHome.home, HOME);
  // Through the server, over Tailscale, and in what an earlier version of the app kept.
  assert.equal(keptAfter(atHome, office).home, HOME);
  assert.equal(keptAfter(atHome, office, TAILSCALE).home, HOME);
  assert.equal(keptAfter({ ...kept, hosts: [TAILSCALE, HOME] }, office).home, HOME);
  const atWork = keptAfter(atHome, office, "10.0.0.4");
  assert.equal(atWork.home, "10.0.0.4");
  assert.equal(sameKept(keptAfter(atHome, office), atWork), false);
  assert.equal(keptAfter({ ...kept, hosts: [TAILSCALE] }, office).home, undefined);
});

void test("a new key comes first, and the ones before it stay until the computer waits with it", () => {
  const once = keptAfter(kept, { ...place, meet: a });
  assert.equal(letters(once), "a");
  const twice = keptAfter(once, { ...place, meet: b });
  assert.equal(letters(twice), "ba");
  assert.equal(sameKept(once, twice), false);
  assert.equal(sameKept(twice, keptAfter(twice, { ...place, meet: b })), true);
  // The computer took the first one, and its word of that got lost.
  assert.equal(letters(keptAfter(twice, { ...place, meet: a })), "ab");
  assert.equal(letters(keptWaiting(twice, b)), "b");
  assert.equal(letters(keptWaiting(twice, a)), "ba", "The later one may still be on its way");
  assert.equal(letters(keptWaiting(twice, c)), "ba");
  assert.equal(letters(keptWaiting(kept, c)), undefined);
});

void test("keys that nobody waits with do not pile up, and the one the computer took stays", () => {
  const all = [a, b, c, d, e].reduce((before, meet) => keptAfter(before, { ...place, meet }), kept);
  // The word of each later one got lost, so the computer still waits with the first.
  assert.equal(letters(all), "edca");
});

void test("the keys go once the person turns the way off, and stay where nothing is said", () => {
  const before = keptAfter(kept, { ...place, meet: a });
  assert.equal(letters(keptAfter(before, place)), "a");
  const off = keptAfter(before, { ...place, meet: null });
  assert.deepEqual(off, { ...kept, home: HOME });
  assert.equal(sameKept(before, off), false);
});
