// What the guide to Tailscale ticks and asks for next. A tick stands only for what this computer has
// seen itself: its own address, and a phone that keeps it or came by it.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  guideNow,
  stopsNow,
  waitsFor,
} from "../../../../src/renderer/settings/phones/tailscale-steps.ts";
import type { OverTailscale, Phone, PhonesView } from "../../../../src/shared/phones.ts";

const phone = (tailscale: OverTailscale, name = "Maya's iPhone"): Phone => ({
  id: name,
  name,
  lastSeenAt: "2027-01-02T09:00:00.000Z",
  here: false,
  notices: null,
  away: null,
  tailscale,
});
const view = (parts: Partial<PhonesView> = {}): PhonesView => ({
  access: { state: "on" },
  tailscale: true,
  away: null,
  phones: [],
  pairing: null,
  ...parts,
});
const now = (parts: Partial<PhonesView>) => {
  const { done, current } = guideNow(view(parts));
  return { done: [...done], current };
};

const stops = (parts: Partial<PhonesView>) => stopsNow(view(parts));

void test("the guide starts at this computer, and ticks it once it has its address on Tailscale", () => {
  assert.deepEqual(now({ tailscale: false }), { done: [], current: "computer" });
  const phones = [phone("notYet")];
  assert.deepEqual(now({ tailscale: false, phones }), { done: [], current: "computer" });
  assert.deepEqual(now({ phones }), { done: ["computer"], current: "home" });
  assert.deepEqual(now({}), { done: ["computer"], current: "home" });
});

void test("one phone that keeps the address is enough for the step at home", () => {
  const last = { done: ["computer", "home"], current: "phone" };
  assert.deepEqual(now({ phones: [phone("kept")] }), last);
  assert.deepEqual(now({ phones: [phone("notYet", "Old phone"), phone("kept")] }), last);
});

void test("one phone that came finishes the guide, whatever another one still needs", () => {
  const finished = { done: ["computer", "home", "phone"], current: undefined };
  assert.deepEqual(now({ phones: [phone("came")] }), finished);
  assert.deepEqual(now({ phones: [phone("notYet", "Old phone"), phone("came")] }), finished);
  // What is off after that is said on its own, and takes no step back.
  assert.deepEqual(now({ tailscale: false, phones: [phone("came")] }), finished);
  assert.deepEqual(now({ access: { state: "off" }, phones: [phone("came")] }), finished);
});

void test("with Tailscale off, a phone that keeps the address has the step at home behind it", () => {
  const phones = [phone("kept")];
  assert.deepEqual(now({ tailscale: false, phones }), { done: ["home"], current: "computer" });
});

void test("what keeps the phones from this computer is known, a port held on some networks too", () => {
  assert.equal(stops({}), undefined);
  assert.equal(stops({ access: { state: "off" } }), "accessOff");
  assert.equal(stops({ access: { state: "offNotSaved" } }), "accessOff");
  assert.equal(stops({ access: { state: "portTaken" } }), "noWay");
  assert.equal(stops({ access: { state: "noAddress" } }), "noWay");
  assert.equal(stops({ access: { state: "failed" } }), "noWay");
  // One of those networks can be Tailscale, where a phone then never comes.
  assert.equal(stops({ access: { state: "on", taken: true } }), "partly");
  assert.equal(stops({ tailscale: false }), "tailscaleOff");
  // Phone access has its button in the guide, so it comes first.
  assert.equal(stops({ tailscale: false, access: { state: "off" } }), "accessOff");
});

void test("a step waits for the phones that can do it now", () => {
  const phones = [phone("notYet", "Old phone"), phone("kept", "New phone")];
  assert.deepEqual(waitsFor("home", phones), ["Old phone", "New phone"]);
  assert.deepEqual(waitsFor("phone", phones), ["New phone"]);
});
