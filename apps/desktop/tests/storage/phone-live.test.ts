// Which tabs a phone hears of (ARCHITECTURE §8), over a real socket. A page needs Electron, so
// phone-seat.e2e.ts tests what a phone does in one. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { TabsOf } from "../../src/main/phone-live.ts";
import { scriptedPhone } from "../scripted-phone.ts";
import { asking, type Desk, isRefused, newInvite, paired, withPhones } from "./phone-desk.ts";

const [FORM, MAIL, PASSED, OTHER, ASKED] = [41, 42, 43, 44, 45];
const [APPLICATION, NEXT] = [7, 8];
const form = { id: FORM, title: "Apply", address: "https://orchard-lane.example/apply" };
const mail = { id: MAIL, title: "Mail", address: "https://mail.example/" };
const passed = { id: PASSED, title: "Terms", address: "https://orchard-lane.example/terms" };
const other = { id: OTHER, title: "Jobs", address: "https://kestrel.example/jobs" };

/** Tabs of `application`, the first of them on show. */
const tabsOf = (application: number, tabs: readonly (typeof form)[]): TabsOf => ({
  application,
  state: {
    title: "",
    address: "",
    canGoBack: true,
    canGoForward: false,
    loading: false,
    look: "system",
    shown: 0,
    tabs: tabs.map((tab) => ({ ...tab, visit: 1 })),
  },
});

/** One application's form beside a tab no application has, and the tabs of the next one. */
function opensTabs({ live }: Desk) {
  tabOwners.bindPrimary(FORM, APPLICATION);
  tabOwners.bindPrimary(PASSED, APPLICATION);
  tabOwners.bindPrimary(OTHER, NEXT);
  live.tabs = [tabsOf(APPLICATION, [form, mail]), tabsOf(NEXT, [other, passed])];
}
const moves = { canGoBack: true, canGoForward: false, loading: false };
const HEARD = {
  type: "browserState",
  tabs: [
    { ...form, application: String(APPLICATION) },
    { ...other, application: String(NEXT) },
  ],
  shown: [
    { tab: FORM, ...moves },
    { tab: OTHER, ...moves },
  ],
};

void test("a phone hears of every application's own tabs alone, and once for each change", () =>
  withPhones(async (desk) => {
    const { phone } = await paired(desk, "Rana’s phone");
    desk.access.tabsChanged();
    opensTabs(desk);
    desk.access.tabsChanged();
    desk.access.tabsChanged();
    assert.deepEqual(await phone.next(), HEARD);
    // The person looks at a tab of their own, which the phone is not told of.
    const [first, next] = desk.live.tabs;
    assert.ok(first && next);
    desk.live.tabs = [{ ...first, state: { ...first.state, shown: 1 } }, next];
    desk.access.tabsChanged();
    assert.deepEqual(await phone.next(), { ...HEARD, shown: HEARD.shown.slice(1) });
    // No page is behind this tab any more, and the other is left in tabs that passed to another.
    for (const tab of [FORM, PASSED]) {
      await phone.send({ type: "watch", tab, width: 390, height: 700 });
      assert.deepEqual(await phone.next(), { type: "unwatched", tab });
    }
  }));

void test("a thousand pages with endless addresses still reach a phone, each cut short", () =>
  withPhones(async (desk) => {
    const { phone } = await paired(desk, "Rana’s phone");
    const ids = Array.from({ length: 1000 }, (_, at) => 40_000 + at);
    const address = `https://careers.example/apply?${"a".repeat(60_000)}`;
    try {
      for (const id of ids) tabOwners.bindPrimary(id, id);
      const title = "T".repeat(60_000);
      desk.live.tabs = ids.map((id) => tabsOf(id, [{ id, title, address }]));
      desk.access.tabsChanged();
      const heard = await phone.next();
      assert.ok(heard.type === "browserState");
      assert.equal(heard.tabs.length, 1000);
      assert.equal(heard.tabs[0]?.address, address.slice(0, 2000));
      assert.equal(heard.tabs[0]?.title.length, 500);
    } finally {
      for (const id of ids) tabOwners.forget(id);
    }
  }));

void test("a phone hears of a page opened for its application beside the agent's, and of no other's", () =>
  withPhones(async (desk) => {
    const { phone } = await paired(desk, "Rana’s phone");
    opensTabs(desk);
    tabOwners.bindSource(ASKED, APPLICATION);
    const asked = { id: ASKED, title: "Careers", address: "https://careers.example/apply" };
    const { state } = tabsOf(APPLICATION, [form, mail, asked]);
    desk.live.tabs = [{ application: APPLICATION, state: { ...state, shown: 2 } }];
    desk.access.tabsChanged();
    const tabs = [form, asked].map((tab) => ({ ...tab, application: String(APPLICATION) }));
    assert.deepEqual(await phone.next(), {
      type: "browserState",
      tabs,
      shown: [{ tab: ASKED, ...moves }],
    });
    // The same tab beside another application's is not that one's.
    desk.live.tabs = [tabsOf(NEXT, [other, asked])];
    desk.access.tabsChanged();
    assert.deepEqual(await phone.next(), {
      type: "browserState",
      tabs: [{ ...other, application: String(NEXT) }],
      shown: [{ tab: OTHER, ...moves }],
    });
  }));

void test("a phone the person did not allow yet hears of no tab and watches none", () =>
  withPhones(async (desk) => {
    const stranger = scriptedPhone(await newInvite(desk));
    assert.deepEqual(await stranger.next(), { type: "opened" });
    await stranger.ask("Another phone");
    const { ask } = await asking(desk);
    const waiting = await stranger.next();
    assert.ok(waiting.type === "pair" && waiting.state === "waiting");
    await stranger.send({ type: "watch", tab: FORM, width: 390, height: 700 });
    await stranger.send({ type: "tap", id: 1, tab: FORM, picture: 1, x: 5, y: 5 });
    opensTabs(desk);
    desk.access.tabsChanged();
    await desk.access.answer(ask, false);
    await isRefused(stranger);
  }));
