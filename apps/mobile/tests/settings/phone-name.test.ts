// The name a person gives this phone goes to the computer once it fits, or the phone says why not.
// The test plays the computer.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FIRST_CALLS } from "@applycalm/core/phone-link/messages";
import { keepsName } from "../../src/settings/phone-name.ts";
import { callsOf, callTo, refuse } from "../../../../packages/core/tests/phone-side/open-here.ts";
import {
  connection,
  here,
  LIMIT,
  NAME,
} from "../../../../packages/core/tests/phone-side/phone-here.ts";
import { until } from "../../../../packages/core/tests/phone-side/test-computer.ts";

const CALL = "renamePhone";

void test("a name goes without the room at its ends, and one that does not fit stays", LIMIT, () =>
  here(async (at) => {
    at.link.pair(at.computer.invite(), NAME);
    const guest = await at.computer.guest();
    await until(() => guest.heard.length > 0);
    await guest.end.allow({ ...at.computer.place, calls: [...FIRST_CALLS, CALL] });
    await connection(at.link, "open");
    for (const none of ["  ", "x".repeat(61), "two\nlines"])
      assert.equal(await keepsName(at.link, none), "notName");
    assert.equal(callsOf(guest, CALL).length, 0);
    const kept = keepsName(at.link, " Kitchen phone ");
    const { id, input } = await callTo(guest, CALL);
    assert.deepEqual(input, { name: "Kitchen phone" });
    await guest.end.send({ type: "answer", id, done: true });
    assert.equal(await kept, "saved");
    const refused = keepsName(at.link, "Hall phone");
    await refuse(guest, await callTo(guest, CALL, 2));
    assert.equal(await refused, "refused");
    const lost = keepsName(at.link, "Hall phone");
    await callTo(guest, CALL, 3);
    at.link.back();
    assert.equal(await lost, "unsure");
  }),
);
