// Whether the person still allows a phone, as a turn it asked for leaves the line, whether it is still
// connected, and whether anyone looks at it (ARCHITECTURE §8).
// The store, the settings and the socket are the real ones. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { listPhones } from "@applycalm/core/paired-devices";
import type { Schema } from "effect";
import { LOOK_MS } from "../../src/main/phone-access.ts";
import { MOST_SILENT } from "../../src/main/phone-listener.ts";
import type { ScriptedPhone } from "../scripted-phone.ts";
import { deskOn, paired, withPhones } from "./phone-desk.ts";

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

void test("a phone that lost its network without a word is not connected any more", () => {
  mock.timers.enable({ apis: ["setInterval"] });
  return withPhones(async (desk) => {
    const { phone } = await paired(desk, "Rana’s phone");
    phone.losesNetwork();
    assert.equal(desk.access.anyHere, true);
    for (let look = 0; look <= MOST_SILENT; look += 1) mock.timers.tick(LOOK_MS);
    await desk.until(({ phones }) => (phones[0]?.here === false ? true : undefined));
    assert.equal(desk.access.anyHere, false);
  }).finally(() => mock.timers.reset());
});

/** Says whether anyone looks at `phone`, and answers whether the computer took that. */
async function says(phone: Omit<ScriptedPhone, "ask">, id: number, input: Schema.Json) {
  await phone.send({ type: "call", id, name: "setLooking", input });
  const answer = await phone.next();
  assert.ok(answer.type === "answer" && answer.id === id, JSON.stringify(answer));
  return answer.done;
}

// A second computer stays connected while nobody is at it. It would keep every notification from a
// phone whose app is closed, which goes out only while nobody sees the same elsewhere.
void test("a connected one that nobody looks at does not count as open", () =>
  withPhones(async (desk) => {
    const { phone } = await paired(desk, "Rana’s old laptop");
    assert.equal(desk.access.anyHere, true);
    assert.equal(await says(phone, 1, false), true);
    assert.equal(desk.access.anyHere, false);
    assert.equal((await desk.access.view()).phones[0]?.here, true);
    assert.equal(await says(phone, 2, "no"), false);
    assert.equal(desk.access.anyHere, false);
    assert.equal(await says(phone, 3, true), true);
    assert.equal(desk.access.anyHere, true);
  }));

void test("one that is open counts beside another that nobody looks at", () =>
  withPhones(async (desk) => {
    const { phone: laptop } = await paired(desk, "Rana’s old laptop");
    await says(laptop, 1, false);
    const { phone } = await paired(desk, "Rana’s phone");
    assert.equal(desk.access.anyHere, true);
    phone.leave();
    await desk.until(({ phones }) => (phones.some(({ here }) => !here) ? true : undefined));
    assert.equal(desk.access.anyHere, false);
  }));
