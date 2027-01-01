// The button of a site card asks the computer for the card's page, and names the card alone.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FIRST_CALLS } from "@applycalm/core/phone-link/messages";
import { openAskedSite, openedOf } from "../../src/jobs/asked-site.ts";
import {
  connection,
  here,
  LIMIT,
  NAME,
} from "../../../../packages/core/tests/phone-side/phone-here.ts";
import { until } from "../../../../packages/core/tests/phone-side/test-computer.ts";
import { callTo } from "./open-here.ts";

const CALL = "openAskedSite";
const CARD = { application: "4", domain: "jobs.example.com", asked: "2026-12-27T09:00:00.000Z" };

void test("the computer hears which card, and its answer says whether the page opened", LIMIT, () =>
  here(async (at) => {
    at.link.pair(at.computer.invite(), NAME);
    const guest = await at.computer.guest();
    await until(() => guest.heard.length > 0);
    await guest.end.allow({ ...at.computer.place, calls: [...FIRST_CALLS, CALL] });
    await connection(at.link, "open");
    for (const [count, value, opened] of [
      [1, true, "opened"],
      [2, false, "failed"],
    ] as const) {
      const pressed = openAskedSite(at.link, CARD);
      const { id, input } = await callTo(guest, CALL, count);
      assert.deepEqual(input, CARD);
      await guest.end.send({ type: "answer", id, done: true, value });
      assert.equal(await pressed, opened);
    }
  }),
);

void test("an older computer needs an update, and a lost answer opens nothing", () => {
  assert.equal(openedOf({ state: "updateComputer" }), "updateComputer");
  assert.equal(openedOf({ state: "unknown" }), "failed");
  assert.equal(openedOf({ state: "refused" }), "failed");
});
