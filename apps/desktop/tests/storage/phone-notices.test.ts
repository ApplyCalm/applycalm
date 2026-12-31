// What the computer sends to a phone whose app is closed. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { removePhone } from "@applycalm/core/paired-devices";
import { NotPassedOn, TokenGone, TooMany } from "@applycalm/server-contract/refusals";
import { Redacted } from "effect";
import { answerCard } from "../../../../packages/core/tests/site-card.ts";
import { Refused, THE_PAGE } from "../../src/main/asker.ts";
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
  desk.server.refuses.push(new TokenGone());
  const sent = desk.notices.changed(await asksSite(desk, "Orchard Lane", "Gardener"));
  const again = await phoneOf(desk, "Another registration");
  await desk.notices.set(again.way, asker);
  await sent;
  await desk.notices.idle();
  assert.equal((await desk.notices.standing()).size, 1);
});

void test("nothing is sent while Phone access is off", async () => {
  const desk = await deskOn();
  await withPhone(desk);
  desk.state.phonesOn = false;
  await desk.changed(await asksSite(desk, "Orchard Lane", "Gardener"));
  assert.deepEqual(passedOn(desk), []);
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
