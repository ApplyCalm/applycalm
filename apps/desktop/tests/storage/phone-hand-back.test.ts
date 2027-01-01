// Hand back on a phone, of the agent's own tab and of a page the person opened to look at.
import assert from "node:assert/strict";
import { test } from "node:test";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { THE_PAGE } from "../../src/main/asker.ts";
import { PhoneCalls } from "../../src/main/phone-calls.ts";
import { CHANNELS } from "../../src/shared/bridge.ts";
import { withPhones } from "./phone-desk.ts";
import { readOf } from "./phone-view.ts";

const [AGENTS, LOOKED_AT, OWN] = [9801, 9802, 9803];
const unasked = async () => assert.fail("Hand back asks for no tab");

void test("Hand back of a page opened to look at, or of a tab of their own, lets go of it alone, and starts no turn", () =>
  withPhones(async ({ workspace }) => {
    tabOwners.bindPrimary(AGENTS, 7);
    tabOwners.bindSource(LOOKED_AT, 7);
    tabOwners.inheritChild(AGENTS, OWN);
    tabOwners.markOwn(OWN);
    const calls = new PhoneCalls();
    const did: string[] = [];
    calls.serve(CHANNELS.handBack, async (input) => {
      did.push(`turn of ${String(input)}`);
    });
    const seat = {
      holds: () => true,
      holdsOneOf: () => true,
      takes: unasked,
      moves: unasked,
      givesBack: () => {
        did.push("let go");
      },
      ownSetup: false,
      looks: () => undefined,
    };
    const back = async (tab: number) => {
      const input = { tab, application: "7" };
      await calls.make({ name: "handBack", input }, { asker: THE_PAGE, seat }, readOf(workspace));
      return did.splice(0);
    };
    try {
      assert.deepEqual(await back(LOOKED_AT), ["let go"]);
      assert.deepEqual(await back(OWN), ["let go"]);
      assert.deepEqual(await back(AGENTS), ["let go", "turn of 7"]);
    } finally {
      for (const tab of [AGENTS, LOOKED_AT, OWN]) tabOwners.forget(tab);
    }
  }));
