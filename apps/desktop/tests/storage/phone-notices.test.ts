// What the computer sends to a phone whose app is closed. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { removePhone } from "@applycalm/core/paired-devices";
import { setSettled } from "@applycalm/core/settle";
import { AppTooOld, NotPassedOn, TokenGone, TooMany } from "@applycalm/server-contract/refusals";
import { Redacted } from "effect";
import { answerCard } from "../../../../packages/core/tests/site-card.ts";
import { phoneAsker, Refused, THE_PAGE } from "../../src/main/asker.ts";
import { callsListed } from "../../src/main/phone-calls.ts";
import { PHONE_NOTICE_FILE } from "../../src/main/phone-notice-file.ts";
import { asksSite, type Desk, deskOn, HOST, phoneOf } from "./phone-notices-desk.ts";

const SITE = "Confirm the employer's site";

/** The words the server passed on since the last look, without the first notification. */
const passedOn = ({ server }: Desk) =>
  server.notices.splice(0).map(({ title, body }) => [title, body]);

/** A phone called Rana’s that gets notifications, past its first one. */
async function withPhone(desk: Desk) {
  const phone = await phoneOf(desk, "Rana’s phone");
  assert.deepEqual(await desk.notices.set(phone.way, phone.asker), { reached: true });
  desk.server.notices.length = 0;
  return phone;
}

const answers = async (desk: Desk, application: number) => {
  await desk.workspace(answerCard(application, { domain: HOST, confirmed: true }));
  await desk.changed(application);
};

void test("a phone gets a first notification, then one that names each application that waits", async () => {
  const desk = await deskOn();
  const { way, asker } = await phoneOf(desk, "Rana’s phone");
  assert.deepEqual(await desk.notices.set(way, asker), { reached: true });
  const on = {
    title: "Notifications are on",
    body: "ApplyCalm tells you here when an application needs you.",
  };
  assert.deepEqual(desk.server.notices.splice(0), [{ phone: way.phone, replaces: "on", ...on }]);
  const application = await asksSite(desk, "Orchard Lane", "Gardener");
  await desk.changed(application);
  await desk.changed(application);
  assert.deepEqual(desk.server.notices, [
    {
      phone: way.phone,
      title: SITE,
      body: "Gardener, Orchard Lane",
      application: String(application),
      replaces: `application-${application}`,
    },
  ]);
  assert.deepEqual(desk.state.failures, []);
});

void test("each phone reads the words in the language of its own app", async () => {
  const desk = await deskOn();
  for (const [name, language] of [
    ["Rana’s phone", "en"],
    ["هاتف رنا", "ar"],
    // An app newer than this one can speak a language this one has no words in.
    ["Le téléphone de Rana", "fr"],
  ] as const) {
    const { way, asker } = await phoneOf(desk, name, language);
    await desk.notices.set(way, asker);
  }
  desk.server.notices.length = 0;
  await desk.changed(await asksSite(desk, "Orchard Lane", "Gardener"));
  assert.deepEqual(passedOn(desk), [
    [SITE, "Gardener, Orchard Lane"],
    ["أكّد موقع جهة العمل", "Gardener، Orchard Lane"],
    [SITE, "Gardener, Orchard Lane"],
  ]);
});

void test("what waited before a phone turned them on is not told of", async () => {
  const desk = await deskOn();
  const old = await asksSite(desk, "Orchard Lane", "Gardener");
  await withPhone(desk);
  await desk.changed(old);
  assert.deepEqual(passedOn(desk), []);
});

void test("nothing is sent while the person can see it, and it is a minute later once they left", async () => {
  const desk = await deskOn();
  await withPhone(desk);
  desk.state.sees = true;
  const [left, answered, seen] = [
    await asksSite(desk, "Orchard Lane", "Gardener"),
    await asksSite(desk, "Harbor Grid", "Designer"),
    await asksSite(desk, "Northwind Books", "Editor"),
  ];
  for (const application of [left, left, answered]) await desk.changed(application);
  assert.deepEqual(passedOn(desk), []);
  await answers(desk, answered);
  desk.state.sees = false;
  assert.equal(await desk.pass(), 61_000);
  assert.equal(await desk.pass(), 61_000);
  assert.deepEqual(passedOn(desk), [[SITE, "Gardener, Orchard Lane"]]);
  assert.deepEqual(desk.state.waiting, []);
  // Who still sits there a minute later saw it, so it is not sent as they leave either.
  desk.state.sees = true;
  await desk.changed(seen);
  await desk.pass();
  desk.state.sees = false;
  await desk.changed(seen);
  assert.deepEqual(passedOn(desk), []);
});

void test("a notice that does not get through is sent again, but not once it is answered", async () => {
  const desk = await deskOn();
  const { id } = await withPhone(desk);
  desk.server.refuses.push(new NotPassedOn(), new TooMany({ seconds: 30 }));
  const application = await asksSite(desk, "Orchard Lane", "Gardener");
  await desk.changed(application);
  assert.deepEqual([...(await desk.notices.standing())], [[id, "failing"]]);
  assert.equal(await desk.pass(), 10_000);
  // The server says to wait for 30 seconds, and the computer waits for 60 by itself.
  assert.equal(await desk.pass(), 60_000);
  assert.deepEqual(passedOn(desk), [[SITE, "Gardener, Orchard Lane"]]);
  assert.deepEqual([...(await desk.notices.standing())], [[id, "on"]]);
  desk.server.down = true;
  const other = await asksSite(desk, "Harbor Grid", "Designer");
  await desk.changed(other);
  await answers(desk, other);
  desk.server.down = false;
  await desk.pass();
  assert.deepEqual(passedOn(desk), []);
  assert.deepEqual(desk.state.waiting, []);
});

void test("a notice is given up after three tries, and the phone gets the next one", async () => {
  const desk = await deskOn();
  await withPhone(desk);
  desk.server.down = true;
  await desk.changed(await asksSite(desk, "Orchard Lane", "Gardener"));
  assert.deepEqual([await desk.pass(), await desk.pass()], [10_000, 60_000]);
  assert.deepEqual(desk.state.waiting, []);
  desk.server.down = false;
  await desk.changed(await asksSite(desk, "Harbor Grid", "Designer"));
  assert.deepEqual(passedOn(desk), [[SITE, "Designer, Harbor Grid"]]);
});

void test("a phone that cannot be reached at first hears so, and is tried again as it calls", async () => {
  const desk = await deskOn();
  const { way, asker } = await phoneOf(desk, "Rana’s phone");
  desk.server.down = true;
  assert.deepEqual(await desk.notices.set(way, asker), { reached: false });
  desk.server.down = false;
  assert.deepEqual(await desk.notices.set(way, asker), { reached: true });
  assert.equal(desk.server.notices.length, 1);
  // It says the same on each connection, which rings nobody again.
  const { pageTold } = desk.state;
  assert.deepEqual(await desk.notices.set(way, asker), { reached: true });
  assert.equal(desk.server.notices.length, 1);
  assert.equal(desk.state.pageTold, pageTold);
  await desk.notices.set({ ...way, language: "ar" }, asker);
  await desk.changed(await asksSite(desk, "Orchard Lane", "Gardener"));
  assert.equal(desk.server.notices[1]?.title, "أكّد موقع جهة العمل");
});

void test("the key of a phone stays in a private file until the phone or the person ends it", async () => {
  const desk = await deskOn();
  const file = join(desk.data, PHONE_NOTICE_FILE);
  const first = await withPhone(desk);
  const second = await withPhone(desk);
  if (process.platform !== "win32") assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.ok(readFileSync(file, "utf8").includes(Redacted.value(first.way.key)));
  await desk.notices.set(null, first.asker);
  assert.ok(!readFileSync(file, "utf8").includes(Redacted.value(first.way.key)));
  // The next start reads it again, and tells of nothing that waited before.
  const old = await asksSite(desk, "Orchard Lane", "Gardener");
  const next = await deskOn(desk.server, desk.data);
  await next.changed(old);
  assert.deepEqual(passedOn(next), []);
  await next.changed(await asksSite(next, "Harbor Grid", "Designer"));
  assert.deepEqual(passedOn(next), [[SITE, "Designer, Harbor Grid"]]);
  assert.deepEqual([...(await next.notices.standing()).keys()], [second.id]);
  await next.workspace(removePhone(second.id));
  await next.notices.sweep();
  assert.equal(existsSync(file), false);
});

void test("a file that cannot be read is said once, and the phone's next call writes it anew", async () => {
  const desk = await deskOn();
  const { way, asker } = await withPhone(desk);
  writeFileSync(join(desk.data, PHONE_NOTICE_FILE), `{"phones":"${Redacted.value(way.key)}"}`);
  const next = await deskOn(desk.server, desk.data);
  assert.equal(next.state.failures.length, 1);
  assert.doesNotMatch(String(next.state.failures[0]), new RegExp(Redacted.value(way.key), "u"));
  assert.deepEqual(await next.notices.set(way, asker), { reached: true });
  assert.equal((await next.notices.standing()).size, 1);
});

void test("a phone removed while the app was closed gets nothing from the next start", async () => {
  const desk = await deskOn();
  const { id } = await withPhone(desk);
  await desk.workspace(removePhone(id));
  const next = await deskOn(desk.server, desk.data);
  await next.changed(await asksSite(next, "Harbor Grid", "Designer"));
  assert.deepEqual(passedOn(next), []);
  assert.equal(existsSync(join(desk.data, PHONE_NOTICE_FILE)), false);
});

void test("nothing goes to a phone before the app knows that the person still allows it", async () => {
  const desk = await deskOn();
  const [removed, stays] = [await withPhone(desk), await withPhone(desk)];
  await desk.workspace(removePhone(removed.id));
  const next = await deskOn(desk.server, desk.data, 1);
  assert.equal(next.state.failures.length, 1);
  await next.changed(await asksSite(next, "Harbor Grid", "Designer"));
  assert.deepEqual(passedOn(next), []);
  // Each phone hands its way over again as it calls.
  await next.notices.set(stays.way, stays.asker);
  desk.server.notices.length = 0;
  await next.changed(await asksSite(next, "Orchard Lane", "Gardener"));
  assert.deepEqual(passedOn(next), [[SITE, "Gardener, Orchard Lane"]]);
});

void test("a phone that was not reached is tried again after the next start, and then no more", async () => {
  const desk = await deskOn();
  const { way, asker, id } = await phoneOf(desk, "Rana’s phone");
  desk.server.down = true;
  assert.deepEqual(await desk.notices.set(way, asker), { reached: false });
  desk.server.down = false;
  const next = await deskOn(desk.server, desk.data);
  assert.deepEqual([...(await next.notices.standing())], [[id, "failing"]]);
  assert.deepEqual(await next.notices.set(way, asker), { reached: true });
  assert.equal(desk.server.notices.length, 1);
  const last = await deskOn(desk.server, desk.data);
  assert.deepEqual([...(await last.notices.standing())], [[id, "on"]]);
  assert.deepEqual(await last.notices.set({ ...way, language: "ar" }, asker), { reached: true });
  assert.equal(desk.server.notices.length, 1);
});

void test("what the person saw and put aside is not told of, nor sent again", async () => {
  const desk = await deskOn();
  await withPhone(desk);
  desk.state.sees = true;
  const [seen, sooner] = [
    await asksSite(desk, "Orchard Lane", "Gardener"),
    await asksSite(desk, "Northwind Books", "Editor"),
  ];
  for (const application of [seen, sooner]) {
    await desk.changed(application);
    await desk.workspace(setSettled(application, true));
  }
  desk.state.sees = false;
  // Something else of it changed before their minute was over.
  await desk.changed(sooner);
  await desk.pass();
  await desk.pass();
  assert.deepEqual(passedOn(desk), []);
  desk.server.down = true;
  const failed = await asksSite(desk, "Harbor Grid", "Designer");
  await desk.changed(failed);
  await desk.workspace(setSettled(failed, true));
  desk.server.down = false;
  await desk.pass();
  assert.deepEqual(passedOn(desk), []);
  assert.deepEqual(desk.state.waiting, []);
});

void test("a phone that the server knows no more is forgotten here too", async () => {
  const desk = await deskOn();
  const file = join(desk.data, PHONE_NOTICE_FILE);
  const refused = await withPhone(desk);
  await refused.saysNo();
  await desk.changed(await asksSite(desk, "Orchard Lane", "Gardener"));
  assert.equal(existsSync(file), false);
  const gone = await withPhone(desk);
  desk.server.phones.delete(gone.way.phone);
  await desk.changed(await asksSite(desk, "Harbor Grid", "Designer"));
  assert.equal(existsSync(file), false);
  assert.deepEqual(desk.state.waiting, []);
});

void test("a refusal for a way the phone replaced meanwhile leaves the new one", async () => {
  const desk = await deskOn();
  const { asker } = await withPhone(desk);
  const { promise, resolve } = Promise.withResolvers<void>();
  desk.state.slow = promise;
  desk.server.refuses.push(new TokenGone());
  await desk.notices.changed(await asksSite(desk, "Orchard Lane", "Gardener"));
  desk.state.slow = Promise.resolve();
  const again = await phoneOf(desk, "Another registration");
  await desk.notices.set(again.way, asker);
  assert.equal(desk.server.refuses.length, 0);
  resolve();
  await desk.notices.idle();
  desk.server.notices.length = 0;
  await desk.changed(await asksSite(desk, "Harbor Grid", "Designer"));
  assert.deepEqual(
    desk.server.notices.map(({ phone }) => phone),
    [again.way.phone],
  );
});

void test("a refusal for the way before leaves the one that is being kept", async () => {
  const desk = await deskOn();
  const { id } = await withPhone(desk);
  const { promise, resolve } = Promise.withResolvers<void>();
  desk.state.slow = promise;
  desk.server.refuses.push(new TokenGone());
  await desk.notices.changed(await asksSite(desk, "Orchard Lane", "Gardener"));
  desk.state.slow = Promise.resolve();
  const again = await phoneOf(desk, "Another registration");
  // The refusal comes while the file with the new way is written.
  let asked = 0;
  const asker = phoneAsker(() => {
    asked += 1;
    if (asked === 2) resolve();
    return true;
  }, id);
  assert.deepEqual(await desk.notices.set(again.way, asker), { reached: true });
  await desk.notices.idle();
  assert.equal(asked, 2);
  assert.deepEqual([...(await desk.notices.standing())], [[id, "on"]]);
});

void test("a phone the person removes while it hands over its way leaves none here", async () => {
  const desk = await deskOn();
  const early = await phoneOf(desk, "Rana’s phone");
  let asked = 0;
  // Allowed as it asks, and not any more once its way would be kept.
  const removedBefore = phoneAsker(() => (asked += 1) === 1, early.id);
  await assert.rejects(desk.notices.set(early.way, removedBefore), Refused);
  assert.deepEqual(desk.server.notices, []);
  const late = await phoneOf(desk, "Rana’s tablet");
  let removes: Promise<void> | undefined;
  const removedAsKept = phoneAsker(() => {
    if (asked === 3)
      removes = desk.workspace(removePhone(late.id)).then(() => desk.notices.sweep());
    asked += 1;
    return true;
  }, late.id);
  await desk.notices.set(late.way, removedAsKept);
  assert.ok(removes !== undefined);
  await removes;
  assert.equal(existsSync(join(desk.data, PHONE_NOTICE_FILE)), false);
});

void test("a removed phone gets nothing, also where its key cannot be deleted from the file", async () => {
  const desk = await deskOn();
  const [removed, stays] = [await withPhone(desk), await withPhone(desk)];
  // The file is written beside its place first, where this folder is in the way.
  const inTheWay = join(desk.data, `${PHONE_NOTICE_FILE}.next`);
  mkdirSync(inTheWay);
  await desk.workspace(removePhone(removed.id));
  await assert.rejects(desk.notices.sweep());
  await desk.changed(await asksSite(desk, "Orchard Lane", "Gardener"));
  const phones = () => desk.server.notices.splice(0).map(({ phone }) => phone);
  assert.deepEqual(phones(), [stays.way.phone]);
  const old = await asksSite(desk, "Northwind Books", "Editor");
  const next = await deskOn(desk.server, desk.data);
  assert.equal(next.state.failures.length, 1);
  await next.changed(old);
  await next.changed(await asksSite(next, "Harbor Grid", "Designer"));
  assert.deepEqual(phones(), [stays.way.phone]);
  rmdirSync(inTheWay);
  await next.notices.sweep();
  const kept = readFileSync(join(desk.data, PHONE_NOTICE_FILE), "utf8");
  assert.ok(!kept.includes(Redacted.value(removed.way.key)));
  assert.ok(kept.includes(Redacted.value(stays.way.key)));
});

void test("a computer too old for the server says so, and calls it no more", async () => {
  const desk = await deskOn();
  const { way, asker, id } = await phoneOf(desk, "Rana’s phone");
  desk.server.tooOld = new AppTooOld();
  assert.deepEqual(await desk.notices.set(way, asker), { reached: false, outdated: true });
  assert.deepEqual([...(await desk.notices.standing())], [[id, "outdated"]]);
  const { calls } = desk.state;
  await desk.changed(await asksSite(desk, "Orchard Lane", "Gardener"));
  assert.deepEqual(await desk.notices.set(way, asker), { reached: false, outdated: true });
  assert.equal(desk.state.calls, calls);
  assert.deepEqual(desk.state.waiting, []);
  // Another start may be of a newer app.
  desk.server.tooOld = undefined;
  const next = await deskOn(desk.server, desk.data);
  assert.deepEqual(await next.notices.set(way, asker), { reached: true });
});

void test("nothing is sent while Phone access is off", async () => {
  const desk = await deskOn();
  await withPhone(desk);
  desk.state.phonesOn = false;
  await desk.changed(await asksSite(desk, "Orchard Lane", "Gardener"));
  assert.deepEqual(passedOn(desk), []);
  // Nor is one sent again that did not get through while it was on.
  desk.state.phonesOn = true;
  desk.server.down = true;
  await desk.changed(await asksSite(desk, "Harbor Grid", "Designer"));
  desk.state.phonesOn = false;
  desk.server.down = false;
  await desk.pass();
  assert.deepEqual(passedOn(desk), []);
  assert.deepEqual(desk.state.waiting, []);
});

void test("names longer than the server takes are cut, and an unnamed application is a new one", async () => {
  const desk = await deskOn();
  await withPhone(desk);
  await desk.changed(await asksSite(desk, "🌳".repeat(200), "Gardener"));
  await desk.changed(await asksSite(desk, null, null));
  const [[, long = ""] = [], [, plain] = []] = passedOn(desk);
  assert.ok(long.length <= 300 && long.endsWith("🌳…"), long);
  assert.equal(plain, "New application");
});

void test("only a phone the person allows hands over a way to it, and only its own", async () => {
  const desk = await deskOn();
  const { way, id } = await phoneOf(desk, "Rana’s phone");
  await assert.rejects(desk.notices.set(way, THE_PAGE), Refused);
  await assert.rejects(
    desk.notices.set(way, { ...THE_PAGE, phone: id, still: () => false }),
    Refused,
  );
  assert.deepEqual(desk.server.notices, []);
});

void test("a phone hears of notifications only from a build that knows ApplyCalm's own server", () => {
  assert.ok(!callsListed(false).includes("setNotices"));
  assert.deepEqual(new Set(callsListed(true)), new Set([...callsListed(false), "setNotices"]));
});
