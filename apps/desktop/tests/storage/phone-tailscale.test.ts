// What Settings' Phones hears of Tailscale at this computer. The addresses are the test's own, as
// no test turns the owner's Tailscale on. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { deskOn, HERE } from "./phone-desk.ts";

void test("Settings hears whether this computer has a Tailscale address, also with Phone access off", async () => {
  const desk = await deskOn();
  assert.equal((await desk.access.view()).tailscale, false);
  desk.addresses = [HERE, "100.64.0.9"];
  assert.equal((await desk.access.view()).tailscale, true);
});
