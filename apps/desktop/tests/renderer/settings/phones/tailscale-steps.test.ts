// What the guide to Tailscale ticks and asks for next. A tick stands only for what this computer has
// seen itself: its own address, and each phone that heard it or came by it.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  GUIDE_STEPS,
  homeStep,
  serverLine,
  stepsDone,
} from "../../../../src/renderer/settings/phones/tailscale-steps.ts";
import type { OverTailscale, Phone, PhonesView } from "../../../../src/shared/phones.ts";

const phone = (tailscale: OverTailscale | null): Phone => ({
  id: "1",
  name: "Maya's iPhone",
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
const done = (parts: Partial<PhonesView>) => [...stepsDone(view(parts))];

void test("nothing is ticked before this computer has an address on Tailscale", () => {
  assert.deepEqual(done({ tailscale: false }), []);
  assert.deepEqual(done({ tailscale: false, phones: [phone(null)] }), []);
});

void test("Tailscale on here ticks this computer's two steps and says nothing of a phone", () => {
  assert.deepEqual(done({}), ["computer", "signIn"]);
  assert.deepEqual(done({ phones: [phone("notYet")] }), ["computer", "signIn"]);
  assert.deepEqual(done({ phones: [phone(null)] }), ["computer", "signIn"]);
});

void test("a phone that heard the address ticks only the step at home, as its Tailscale is unseen", () => {
  assert.deepEqual(done({ phones: [phone("told")] }), ["computer", "signIn", "home"]);
});

void test("a phone that came ticks everything, and one that is missing keeps its steps open", () => {
  assert.deepEqual(done({ phones: [phone("came")] }), [...GUIDE_STEPS]);
  const both = [phone("came"), phone("told")];
  assert.deepEqual(done({ phones: both }), ["computer", "signIn", "home"]);
  assert.deepEqual(done({ phones: [phone("came"), phone("notYet")] }), ["computer", "signIn"]);
});

void test("the step at home offers what is missing before a phone can connect at all", () => {
  const phones = [phone("notYet")];
  assert.equal(homeStep(view({ access: { state: "off" }, phones })), "accessOff");
  assert.equal(homeStep(view({ access: { state: "offNotSaved" } })), "accessOff");
  assert.equal(homeStep(view({ access: { state: "portTaken" }, phones })), "noWay");
  assert.equal(homeStep(view({ access: { state: "noAddress" } })), "noWay");
  assert.equal(homeStep(view()), "noPhone");
  assert.equal(homeStep(view({ tailscale: false })), "noPhone");
  assert.equal(homeStep(view({ tailscale: false, phones })), "unknown");
  assert.equal(homeStep(view({ phones })), "phones");
});

void test("Away from home is spoken of only in a build that has the server, and while it works", () => {
  assert.equal(serverLine(null), undefined);
  assert.equal(serverLine({ choice: "off" }), "off");
  assert.equal(serverLine({ choice: "offNotSaved" }), "off");
  assert.equal(serverLine({ choice: "on" }), "on");
  assert.equal(serverLine({ choice: "on", trouble: "noServer" }), undefined);
});
