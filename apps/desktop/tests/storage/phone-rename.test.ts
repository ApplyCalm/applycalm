// What a phone changes of its own on the computer: the name it has there, and nothing of another
// phone. A scripted phone asks over a real socket (phone-desk.ts), and the store is a real one.
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { PhoneRenamed } from "@applycalm/core/phone-link/phone-name";
import type { Schema } from "effect";
import { phoneAsker, Refused, THE_PAGE } from "../../src/main/asker.ts";
import { checkedHandler } from "../../src/main/checked-handler.ts";
import { RENAME_PHONE } from "../../src/main/phone-calls.ts";
import { scriptedPhone, type ScriptedPhone } from "../scripted-phone.ts";
import { type Desk, paired, withPhones } from "./phone-desk.ts";

/** Serves the call as phones-ipc.ts does for the app. */
function servesNames({ access, calls }: Desk): void {
  const handler = checkedHandler(PhoneRenamed, (given, asker) => access.rename(given, asker));
  calls.serve(RENAME_PHONE, (raw, asker) => handler(true, raw, asker));
}

/** Asks for another name, and answers whether the computer kept it. */
async function renames(phone: ScriptedPhone, input: Schema.Json): Promise<boolean> {
  await phone.send({ type: "call", id: 7, name: "renamePhone", input });
  for (;;) {
    const heard = await phone.next();
    assert.notEqual(heard.type, "closed");
    if (heard.type === "answer") return heard.done;
  }
}

const namesOf = async ({ access }: Desk) =>
  new Set((await access.view()).phones.map(({ name }) => name));

void test("a phone changes its own name and no other, which Settings and its next call hear", () =>
  withPhones(async (desk) => {
    servesNames(desk);
    const { phone: other } = await paired(desk, "Rana’s tablet");
    const { phone, invite } = await paired(desk, "Rana’s phone");
    const tablet = (await desk.access.view()).phones.find(({ name }) => name === "Rana’s tablet");
    const told = desk.told();
    // It names the other one too, which nobody asked it about.
    assert.equal(await renames(phone, { name: "هاتف العمل", phone: tablet?.id ?? null }), true);
    assert.deepEqual(await namesOf(desk), new Set(["Rana’s tablet", "هاتف العمل"]));
    assert.equal(desk.told(), told + 1);
    const before = Date.now();
    const again = scriptedPhone(invite, phone.own);
    assert.deepEqual(await again.next(), { type: "opened" });
    const heard = await again.next();
    assert.ok(heard.type === "pair" && heard.state === "allowed");
    assert.equal(heard.phone, "هاتف العمل");
    // The computer's own time, by which a phone with a wrong clock counts.
    assert.ok(heard.now !== undefined && heard.now >= before && heard.now <= Date.now());
    other.leave();
  }));

void test("a name that could disguise itself, shows as none or is too long changes nothing", () =>
  withPhones(async (desk) => {
    servesNames(desk);
    const { phone } = await paired(desk, "Rana’s phone");
    const turned = `Rana${String.fromCodePoint(0x202e)}phone`;
    const blank = String.fromCodePoint(0x200b);
    for (const input of [null, {}, "New", "", "  ", turned, blank, "a".repeat(61)])
      assert.equal(
        await renames(phone, typeof input === "string" ? { name: input } : input),
        input === "New",
        JSON.stringify(input),
      );
    assert.deepEqual(await namesOf(desk), new Set(["New"]));
  }));

void test("a phone the person removed changes no name, and neither does the app's page", () =>
  withPhones(async (desk) => {
    const { access } = desk;
    await paired(desk, "Rana’s tablet");
    await paired(desk, "Lost phone");
    const lost = (await access.view()).phones.find(({ name }) => name === "Lost phone");
    const id = Number(lost?.id);
    const still = (await access.allowed(id)) ?? assert.fail("The phone is allowed");
    await access.remove(id);
    for (const asker of [phoneAsker(still, id), THE_PAGE])
      await assert.rejects(access.rename({ name: "New name" }, asker), Refused);
    assert.deepEqual(await namesOf(desk), new Set(["Rana’s tablet"]));
  }));
