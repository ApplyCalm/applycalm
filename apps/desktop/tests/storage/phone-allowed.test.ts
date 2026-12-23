// Whether the person still allows a phone, as a turn it asked for leaves the line (ARCHITECTURE §8).
// The store, the settings and the socket are the real ones. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { listPhones } from "@applycalm/core/paired-devices";
import { deskOn, paired } from "./phone-desk.ts";

void test("a phone is allowed while it is paired and Phone access is on, also after a restart", async () => {
  const desk = await deskOn();
  const { access, workspace, data } = desk;
  await access.turn(true);
  const { phone } = await paired(desk, "Rana’s phone");
  const id = Number((await access.view()).phones[0]?.id);
  const still = await access.allowed(id);
  assert.equal(still?.(), true);
  assert.equal(await access.allowed(id + 1), undefined);
  // What was asked before an Off does not count once Phone access is on again.
  await access.turn(false);
  assert.equal(await access.allowed(id), undefined);
  await access.turn(true);
  assert.equal(still(), false);
  assert.equal((await access.allowed(id))?.(), true);
  phone.leave();
  await access.quit();
  const again = await deskOn(data);
  await again.access.start();
  const later = await again.access.allowed(id);
  assert.equal(later?.(), true);
  await again.access.remove(id);
  assert.equal(later(), false);
  assert.equal(await again.access.allowed(id), undefined);
  assert.deepEqual(await workspace(listPhones), []);
  await again.access.quit();
});
