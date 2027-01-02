// What the guide to Tailscale ticks and asks for next. A tick stands only for what this computer has
// seen itself: its own address, and a phone that keeps it or came by it.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addedAgain,
  atHome,
  canTry,
  guideNow,
  stopsNow,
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

void test("a phone that has to be added again ticks nothing, and the step at home is next", () => {
  const phones = [phone("addAgain")];
  assert.deepEqual(now({ phones }), { done: ["computer"], current: "home" });
  assert.deepEqual(now({ tailscale: false, phones }), { done: [], current: "computer" });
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

void test("at home, each phone is waited for by what it still has to do", () => {
  const phones = [
    { ...phone("notYet", "Old app"), here: true },
    phone("notYet", "In a drawer"),
    phone("addAgain", "Cut off"),
    { ...phone("kept", "Ready"), here: true },
  ];
  assert.deepEqual(atHome(phones), {
    saving: ["Old app"],
    awaited: ["In a drawer"],
    addAgain: ["Cut off"],
  });
});

/** Entries by their age, the oldest first, as their numbers tell it. */
const entries = (...parts: readonly Phone[]) =>
  parts.map((one, at): Phone => ({ ...one, id: String(at + 9) }));

void test("the old entry of a phone that was added again is asked for no more", () => {
  for (const since of ["notYet", "kept", "came"] as const) {
    // The list has them by when each was last here, and not by their age.
    const phones = entries(phone("addAgain"), phone(since)).toReversed();
    assert.deepEqual(atHome(phones).addAgain, []);
    assert.deepEqual([...addedAgain(phones)], ["9"]);
  }
  // Two entries of before with one name are named once.
  const both = entries(phone("addAgain"), phone("addAgain"));
  assert.deepEqual(atHome(both).addAgain, ["Maya's iPhone"]);
});

void test("of two phones with one name, the second has to be added again too", () => {
  const one = entries(phone("addAgain"), phone("addAgain"), phone("kept"));
  assert.deepEqual(atHome(one).addAgain, ["Maya's iPhone"]);
  assert.equal(addedAgain(one).size, 1);
  const two = entries(phone("addAgain"), phone("addAgain"), phone("kept"), phone("notYet"));
  assert.deepEqual(atHome(two).addAgain, []);
  assert.equal(addedAgain(two).size, 2);
  // One that was there before the old entry is another phone, and so is one of another name.
  for (const other of [
    entries(phone("kept"), phone("addAgain")),
    entries(phone("addAgain"), phone("kept", "Omar's phone")),
  ])
    assert.deepEqual(atHome(other).addAgain, ["Maya's iPhone"]);
});

void test("a phone is waited for over Tailscale only while this computer can hear it", () => {
  const phones = [phone("notYet", "Old phone"), phone("kept", "New phone"), phone("addAgain", "B")];
  assert.deepEqual(canTry(view({ phones })), ["New phone"]);
  assert.deepEqual(canTry(view({ phones, access: { state: "on", taken: true } })), ["New phone"]);
  for (const state of ["off", "offNotSaved", "noAddress", "portTaken", "failed"] as const)
    assert.deepEqual(canTry(view({ phones, access: { state } })), []);
});
