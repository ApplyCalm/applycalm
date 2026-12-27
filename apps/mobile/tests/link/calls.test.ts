// What the phone asks of the computer, on the connection it goes over.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CALL_MS } from "../../src/link/calls.ts";
import { callTo } from "../jobs/open-here.ts";
import { connection, here, LIMIT, nextCall, paired, ROW } from "./phone-here.ts";
import { until } from "./test-computer.ts";

void test("a call without an open connection is not sent, now or later", LIMIT, () =>
  here(async (at) => {
    assert.deepEqual(await at.link.ask("getJob", "7"), { state: "unknown" });
    const guest = await paired(at);
    guest.end.end();
    await connection(at.link, "calling");
    assert.deepEqual(await at.link.ask("getJob", "8"), { state: "unknown" });
    await nextCall(at.clock);
    const back = await at.computer.guest(2);
    await back.end.allow(at.computer.place);
    await connection(at.link, "open");
    void at.link.ask("getJob", "9");
    assert.equal((await callTo(back, "getJob")).input, "9");
  }),
);

void test("each answer ends its own call, whatever their order", LIMIT, () =>
  here(async (at) => {
    const guest = await paired(at);
    const [first, second] = [at.link.ask("getJob", "7"), at.link.ask("getJob", "8")];
    const [one, two] = [await callTo(guest, "getJob"), await callTo(guest, "getJob", 2)];
    await guest.end.send({ type: "answer", id: two.id, done: true, value: "eight" });
    await guest.end.send({ type: "answer", id: one.id, done: false });
    assert.deepEqual(await second, { state: "done", value: "eight" });
    assert.deepEqual(await first, { state: "refused" });
    // An answered call leaves no wait behind.
    assert.ok(!at.clock.waiting.some(({ ms }) => ms === CALL_MS));
  }),
);

void test("leaving the front ends every call as not known", LIMIT, () =>
  here(async (at) => {
    const guest = await paired(at);
    const call = at.link.ask("getJob", "7");
    await callTo(guest, "getJob");
    at.link.back();
    assert.deepEqual(await call, { state: "unknown" });
  }),
);

void test(
  "a computer from before a call is not asked for it, and keeps the connection",
  LIMIT,
  () =>
    here(async (at) => {
      const guest = await paired(at);
      assert.deepEqual(await at.link.ask("listApplications", { after: null }), {
        state: "updateComputer",
      });
      void at.link.ask("getJob", "7");
      await callTo(guest, "getJob");
      assert.deepEqual(
        guest.heard.flatMap((message) => (message.type === "call" ? [message.name] : [])),
        ["getJob"],
      );
    }),
);

void test("a computer that names its calls is asked for those alone", LIMIT, () =>
  here(async (at) => {
    const guest = await paired(at);
    await guest.end.allow({ ...at.computer.place, calls: ["listApplications", "aCallOfLater"] });
    await guest.end.send({ type: "needsYou", waiting: [] });
    await until(() => {
      const view = at.link.view();
      return view.state === "paired" && view.waiting !== undefined;
    });
    assert.deepEqual(
      [at.link.carries("listApplications"), at.link.carries("getJob")],
      [true, false],
    );
    void at.link.ask("listApplications", { after: null });
    assert.deepEqual((await callTo(guest, "listApplications")).input, { after: null });
    assert.deepEqual(await at.link.ask("getJob", "7"), { state: "updateComputer" });
    // Its next version may know another one.
    await guest.end.allow({ ...at.computer.place, calls: ["getJob"] });
    await guest.end.send({ type: "needsYou", waiting: [ROW] });
    await until(() => {
      const view = at.link.view();
      return view.state === "paired" && view.waiting?.length === 1;
    });
    void at.link.ask("getJob", "7");
    await callTo(guest, "getJob");
  }),
);
