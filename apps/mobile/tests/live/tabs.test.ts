// The tabs of the person's applications on the phone, against the real connection.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LiveTabs, NO_TABS_MS } from "../../src/live/tabs.ts";
import {
  connection,
  here,
  LIMIT,
  nextCall,
  paired,
} from "../../../../packages/core/tests/phone-side/phone-here.ts";
import { until } from "../../../../packages/core/tests/phone-side/test-computer.ts";
import { names, OTHER, TAB } from "./page-here.ts";

const ids = (tabs: LiveTabs) => tabs.of("7")?.tabs.map(({ id }) => id);

void test("an application has the tabs the computer names for it, and no other's", LIMIT, () =>
  here(async (at) => {
    const guest = await paired(at);
    const tabs = new LiveTabs(at.link, at.clock);
    assert.equal(tabs.of("7"), undefined);
    await names(guest, 6, TAB, OTHER);
    await until(() => tabs.of("7"));
    assert.deepEqual(ids(tabs), [5, 6]);
    assert.equal(tabs.of("7")?.onShow?.tab, 6);
    assert.deepEqual(tabs.of("4"), { tabs: [], onShow: undefined });
  }),
);

void test("a computer that says nothing of tabs has none, until it names one", LIMIT, () =>
  here(async (at) => {
    const guest = await paired(at);
    const tabs = new LiveTabs(at.link, at.clock);
    assert.ok(at.clock.waiting.some(({ ms }) => ms === NO_TABS_MS));
    for (const wait of at.clock.waiting) if (wait.ms === NO_TABS_MS) wait.run();
    assert.deepEqual(ids(tabs), []);
    await names(guest, 5, TAB);
    await until(() => ids(tabs)?.length === 1);
  }),
);

void test("tabs from before the connection was lost are not taken for those of now", LIMIT, () =>
  here(async (at) => {
    const guest = await paired(at);
    const tabs = new LiveTabs(at.link, at.clock);
    await names(guest, 5, TAB);
    await until(() => ids(tabs));
    guest.end.end();
    await connection(at.link, "calling");
    assert.equal(tabs.of("7"), undefined);
    assert.equal(tabs.said()?.tabs.length, 2);
    await nextCall(at.clock);
    const again = await at.computer.guest(2);
    await again.end.allow(at.computer.place);
    await connection(at.link, "open");
    assert.equal(tabs.of("7"), undefined);
    await names(again, 5, TAB);
    await until(() => ids(tabs));
    await at.link.forget();
    assert.equal(tabs.said(), undefined);
  }),
);
