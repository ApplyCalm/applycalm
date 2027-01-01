// The searches for jobs on the phone, read as the person comes to them and as one changes. The test
// plays the computer. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { FIRST_CALLS } from "@applycalm/core/phone-link/messages";
import { LookList } from "../../src/finds/look-list.ts";
import { connection, here, LIMIT } from "../../../../packages/core/tests/phone-side/phone-here.ts";
import { until } from "../../../../packages/core/tests/phone-side/test-computer.ts";
import { callsOf, callTo, refuse } from "../../../../packages/core/tests/phone-side/open-here.ts";
import { allowed, answers, carriedOut, changed, comesBack } from "./look-here.ts";

const row = (name: string) => ({
  id: "2",
  name,
  now: "ended",
  site: null,
  lookedAt: null,
  jobs: 3,
  fresh: 0,
  read: 1,
  missed: 0,
  pages: 0,
});
const names = (list: LookList) =>
  list
    .shown()
    .rows?.map(({ name }) => name)
    .join();

void test("the list is read as the person comes to it and each time a search changes", LIMIT, () =>
  here(async (at) => {
    const guest = await allowed(at);
    const list = new LookList(at.link);
    assert.equal(callsOf(guest, "listLooks").length, 0);
    list.watched(true);
    await answers(guest, ["listLooks", 1], { looks: [row("Maps")] });
    await until(() => names(list) === "Maps");
    await guest.end.send(changed(1));
    await answers(guest, ["listLooks", 2], { looks: [row("Maps, Berlin")] });
    await until(() => names(list) === "Maps, Berlin");
    // What the computer repeats every ten seconds asks for nothing.
    await guest.end.send(changed(1));
    await carriedOut(at, guest);
    assert.equal(callsOf(guest, "listLooks").length, 2);
  }),
);

void test("nothing is read for a list the person does not have before them", LIMIT, () =>
  here(async (at) => {
    const guest = await allowed(at);
    const list = new LookList(at.link);
    list.watched(true);
    await answers(guest, ["listLooks", 1], { looks: [row("Maps")] });
    await until(() => names(list) === "Maps");
    list.watched(false);
    await guest.end.send(changed(1));
    await carriedOut(at, guest);
    assert.equal(callsOf(guest, "listLooks").length, 1);
  }),
);

void test(
  "the person hears why there is no list, and an old one stays under the reason",
  LIMIT,
  () =>
    here(async (at) => {
      const guest = await allowed(at);
      const list = new LookList(at.link);
      list.watched(true);
      await refuse(guest, await callTo(guest, "listLooks"));
      await until(() => list.shown().trouble === "failed");
      list.again();
      await answers(guest, ["listLooks", 2], { looks: [row("Maps")] });
      await until(() => names(list) === "Maps");
      const again = await comesBack(at);
      await refuse(again, await callTo(again, "listLooks"));
      await until(() => list.shown().trouble === "failed");
      assert.equal(names(list), "Maps");
      await at.link.forget();
      assert.equal(list.shown().rows, undefined);
    }),
);

void test("a computer from before the searches is not asked for them", LIMIT, () =>
  here(async (at) => {
    const guest = await allowed(at, FIRST_CALLS);
    const list = new LookList(at.link);
    list.watched(true);
    await until(() => list.shown().trouble === "updateComputer");
    assert.equal(callsOf(guest, "listLooks").length, 0);
  }),
);

void test("a list this app cannot read says that the app is too old", LIMIT, () =>
  here(async (at) => {
    const guest = await allowed(at);
    const list = new LookList(at.link);
    list.watched(true);
    await answers(guest, ["listLooks", 1], "of a later version");
    await connection(at.link, "updatePhone");
    assert.equal(list.shown().rows, undefined);
  }),
);

void test("a read that the connection cut off is asked again on the next one", LIMIT, () =>
  here(async (at) => {
    const guest = await allowed(at);
    const list = new LookList(at.link);
    list.watched(true);
    await callTo(guest, "listLooks");
    await answers(await comesBack(at), ["listLooks", 1], { looks: [row("Maps")] });
    await until(() => names(list) === "Maps");
  }),
);
