// Another port for the phones, and what is noted of those that know the old one. Real sockets and a
// real workspace, with made-up phones (AGENTS.md, rules 8 and 19).
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:net";
import { test } from "node:test";
import { nodeCrypto } from "@applycalm/core/phone-link/node-crypto";
import { pairPhone } from "@applycalm/core/paired-devices";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { type Desk, deskOn, HERE, newInvite, paired, withPhones } from "./phone-desk.ts";

/** Another program holds the port of `desk` on one network from now on. */
async function takenOnOne(desk: Desk, port: number) {
  const other = createServer().unref();
  other.listen(port, "::1");
  await once(other, "listening");
  desk.addresses = [HERE, "::1"];
  await desk.access.turn(false);
  await desk.access.turn(true);
  return other;
}

void test("a phone allowed just before the old port closes has to be added again too", () =>
  withPhones(async (desk) => {
    const other = await takenOnOne(desk, (await newInvite(desk)).port);
    let allowed: Promise<unknown> | undefined;
    // The addresses are read as the new port is looked for, while the old one still lets a phone in.
    Object.defineProperty(desk, "addresses", {
      get: () => {
        allowed ??= desk.workspace(
          pairPhone({ name: "Rana’s phone", publicKey: nodeCrypto.newKeyPair().publicKey }),
        );
        return [HERE, "::1"];
      },
    });
    await desk.access.otherPort();
    await allowed;
    assert.deepEqual(
      (await desk.access.view()).phones.map(({ tailscale }) => tailscale),
      ["addAgain"],
    );
    other.close();
  }));

void test("another port is taken also where the phones from before cannot be noted", async () => {
  const desk = await deskOn();
  await desk.access.turn(true);
  const { invite } = await paired(desk, "Rana’s phone");
  const other = await takenOnOne(desk, invite.port);
  const rename = (from: string, to: string) =>
    desk.workspace(
      Effect.flatMap(
        SqlClient.SqlClient,
        (sql) => sql`ALTER TABLE ${sql(from)} RENAME TO ${sql(to)}`,
      ),
    );
  await rename("paired_devices", "paired_devices_away");
  await desk.access.otherPort();
  assert.equal(desk.faults.length, 1, "The log says it");
  await rename("paired_devices_away", "paired_devices");
  assert.deepEqual((await desk.access.view()).access, { state: "on" });
  assert.notEqual((await newInvite(desk)).port, invite.port);
  await desk.access.quit();
  other.close();
});
