// Which tabs the plus opens its tab in, while the first page there is still another application's
// (Next 890): that page goes only for the application the person pressed the plus in.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { tabsForNew } from "../../src/main/new-tab.ts";

const PAGE = 9820;
const [A, B] = [1, 2];
afterEach(() => tabOwners.forget(PAGE));

/** The plus pressed in `A`, whose tabs show another one's page. `meanwhile` happens as it waits. */
async function pressed(meanwhile: (state: { open: number; goesOn: boolean }) => void) {
  const tab = { page: { id: PAGE } };
  const state = { open: A, goesOn: false };
  const did: string[] = [];
  let now: typeof tab | undefined;
  tabOwners.bindPrimary(PAGE, A);
  const given = await tabsForNew({
    persons: () => tab,
    now: () => now,
    open: () => state.open,
    follow: () => void (now = state.open === A ? tab : undefined),
    goesOn: (application) => application === A && state.goesOn,
    betweenTurns: async (step) => {
      meanwhile(state);
      return step();
    },
    empties: async () => void did.push("emptied"),
  });
  return { did, given: given === tab };
}

void test("the page of the application before makes way for the person's new tab", async () => {
  assert.deepEqual(await pressed(() => undefined), { did: ["emptied"], given: true });
});

void test("it stays once a turn goes on there, or the person or another turn moved on meanwhile", async () => {
  const stays = { did: [], given: false };
  assert.deepEqual(await pressed((state) => void (state.goesOn = true)), stays);
  assert.deepEqual(await pressed((state) => void (state.open = B)), stays);
  // The turn of the first one can work there by now, and the open one has none.
  assert.deepEqual(
    await pressed((state) => Object.assign(state, { open: B, goesOn: true })),
    stays,
  );
  assert.deepEqual(await pressed(() => tabOwners.bindPrimary(PAGE, B)), stays);
});
