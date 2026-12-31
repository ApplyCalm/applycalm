// What stands on a phone's lock screen while its app is closed. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { removePhone } from "@applycalm/core/paired-devices";
import { OLD_MS, RENEW_MS } from "@applycalm/core/phone-link/lock-screen";
import { AppTooOld, NotPassedOn, TooMany } from "@applycalm/server-contract/refusals";
import { DateTime } from "effect";
import { answerCard } from "../../../../packages/core/tests/site-card.ts";
import { PHONE_NOTICE_FILE } from "../../src/main/phone-notice-file.ts";
import { lockScreensOn, showing } from "./phone-lock-screens-desk.ts";
import { asksSite, type Desk, deskOn, HOST } from "./phone-notices-desk.ts";

const MINUTE = 60_000;

/** What the server passed on to lock screens since the last look. */
const passedOn = ({ server }: Desk) =>
  server.lockScreens.splice(0).map(({ status, shows, news }) => ({ status, shows, news }));

const inFile = ({ data }: Desk) => readFileSync(join(data, PHONE_NOTICE_FILE), "utf8");

/** A desk where one application waits, and a phone that showed it and whose app closed just now. */
async function closed() {
  const desk = await deskOn();
  const phone = await showing(desk);
  const application = await asksSite(desk, "Orchard Lane", "Gardener");
  const screens = lockScreensOn(desk);
  await screens.changed();
  desk.server.lockScreens.length = 0;
  return { desk, phone, application, ...screens };
}

void test("the computer keeps a lock screen up to date from the moment the phone's app closes", async () => {
  const desk = await deskOn();
  const { id } = await showing(desk);
  const { state, changed, drawn } = lockScreensOn(desk);
  state.here.add(id);
  await asksSite(desk, "Orchard Lane", "Gardener");
  await changed();
  assert.deepEqual(passedOn(desk), []);
  state.here.delete(id);
  const before = Date.now();
  await changed();
  const oldAt = DateTime.toEpochMillis(desk.server.lockScreens[0]?.oldAt ?? DateTime.makeUnsafe(0));
  assert.ok(oldAt >= before + OLD_MS && oldAt <= Date.now() + OLD_MS);
  // The phone showed the same as it left, so this one only moves the time on.
  const one = await drawn();
  assert.match(one, /Needs you: .Orchard Lane.*Gardener.*Confirm the site.*"space"/u);
  assert.deepEqual(passedOn(desk), [{ status: "status-1", shows: one, news: false }]);
  await changed();
  assert.deepEqual(passedOn(desk), []);
  await asksSite(desk, "Harbor Grid", "Designer");
  await changed();
  assert.deepEqual(passedOn(desk), [{ status: "status-1", shows: await drawn(), news: true }]);
  assert.deepEqual(state.failures, []);
});

void test("it says the same again before the lock screen counts it as old", async () => {
  const { desk, pass, drawn } = await closed();
  assert.deepEqual(await pass(), [RENEW_MS]);
  const again = [{ status: "status-1", shows: await drawn(), news: false }];
  assert.deepEqual(passedOn(desk), again);
  assert.deepEqual(await pass(), [RENEW_MS]);
  assert.deepEqual(passedOn(desk), again);
});

void test("a wait from before the last change says nothing", async () => {
  const { desk, changed, pass } = await closed();
  await asksSite(desk, "Harbor Grid", "Designer");
  await changed();
  passedOn(desk);
  assert.deepEqual(await pass(), [RENEW_MS, RENEW_MS]);
  assert.equal(passedOn(desk).length, 1);
});

void test("it goes once nothing waits and nothing works, and is not called again", async () => {
  const { desk, application, changed, pass, state } = await closed();
  assert.match(inFile(desk), /"lockScreen"/u);
  await desk.workspace(answerCard(application, { domain: HOST, confirmed: true }));
  await changed();
  assert.deepEqual(passedOn(desk), []);
  assert.deepEqual(
    desk.server.ended.map(({ status }) => status),
    ["status-1"],
  );
  assert.doesNotMatch(inFile(desk), /"lockScreen"/u);
  await asksSite(desk, "Harbor Grid", "Designer");
  await changed();
  await pass();
  assert.deepEqual(passedOn(desk), []);
  // The way for notifications stays.
  assert.equal((await desk.notices.standing()).size, 1);
  assert.deepEqual(state.failures, []);
});

void test("it goes as the person turns Phone access off", async () => {
  const { desk, state, changed } = await closed();
  state.phonesOn = false;
  await changed();
  assert.equal(desk.server.ended.length, 1);
  assert.deepEqual(passedOn(desk), []);
});

void test("one that did not get through is sent a minute later, or when the server says", async () => {
  const { desk, state, changed, pass, drawn } = await closed();
  await pass();
  passedOn(desk);
  desk.server.refuses.push(new NotPassedOn());
  await asksSite(desk, "Harbor Grid", "Designer");
  await changed();
  const { calls } = desk.state;
  await asksSite(desk, "Quay Side Press", "Editor");
  await changed();
  assert.equal(desk.state.calls, calls);
  desk.server.refuses.push(new TooMany({ seconds: 300 }));
  assert.deepEqual(await pass(), [RENEW_MS, MINUTE]);
  assert.deepEqual(passedOn(desk), []);
  assert.deepEqual(await pass(), [5 * MINUTE]);
  assert.deepEqual(passedOn(desk), [{ status: "status-1", shows: await drawn(), news: true }]);
  assert.deepEqual(state.failures, []);
});

void test("an end that did not get through is tried again", async () => {
  const { desk, state, changed, pass } = await closed();
  desk.server.refuses.push(new NotPassedOn());
  state.phonesOn = false;
  await changed();
  assert.equal(desk.server.ended.length, 0);
  assert.match(inFile(desk), /"lockScreen"/u);
  assert.deepEqual(await pass(), [RENEW_MS, MINUTE]);
  assert.equal(desk.server.ended.length, 1);
  assert.doesNotMatch(inFile(desk), /"lockScreen"/u);
});

void test("one the person swiped away is not called again", async () => {
  const { desk, phone, changed } = await closed();
  await phone.says({ lockScreen: null });
  await asksSite(desk, "Harbor Grid", "Designer");
  await changed();
  assert.doesNotMatch(inFile(desk), /"lockScreen"/u);
  const { calls } = desk.state;
  await asksSite(desk, "Quay Side Press", "Editor");
  await changed();
  assert.equal(desk.state.calls, calls);
});

void test("a removed phone keeps no name on its lock screen", async () => {
  const { desk, phone, changed } = await closed();
  await desk.workspace(removePhone(phone.id));
  await desk.notices.sweep();
  await changed();
  assert.equal(desk.server.ended.length, 1);
  await changed();
  assert.equal(desk.server.ended.length, 1);
});

void test("the next start of the app goes on with it, once Phone access is up", async () => {
  const { desk } = await closed();
  const next = await deskOn(desk.server, desk.data);
  const { state, changed, drawn } = lockScreensOn(next);
  state.served = false;
  await changed();
  assert.deepEqual(passedOn(next), []);
  state.served = true;
  await changed();
  assert.deepEqual(passedOn(next), [{ status: "status-1", shows: await drawn(), news: false }]);
});

void test("the phone's open app shows it itself, and the computer goes on after it", async () => {
  const { desk, phone, state, changed, pass, drawn } = await closed();
  state.here.add(phone.id);
  await changed();
  await asksSite(desk, "Harbor Grid", "Designer");
  await changed();
  await pass();
  assert.deepEqual(passedOn(desk), []);
  state.here.delete(phone.id);
  await changed();
  assert.deepEqual(passedOn(desk), [{ status: "status-1", shows: await drawn(), news: false }]);
});

void test("another status the phone started takes the place of the one before", async () => {
  const { desk, phone, changed, drawn } = await closed();
  // It came and went between two looks of the computer.
  await phone.shows("status-2");
  assert.equal(desk.server.notices.length, 0);
  await changed();
  assert.deepEqual(passedOn(desk), [{ status: "status-2", shows: await drawn(), news: false }]);
});

void test("the end of the status before leaves the one the phone hands over meanwhile", async () => {
  const { desk, phone, state, lockScreens, changed } = await closed();
  const answer = Promise.withResolvers<void>();
  desk.state.slow = answer.promise;
  state.phonesOn = false;
  lockScreens.changed();
  desk.state.slow = Promise.resolve();
  await phone.shows("status-2");
  answer.resolve();
  await lockScreens.idle();
  assert.match(inFile(desk), /"status-2"/u);
  await changed();
  assert.doesNotMatch(inFile(desk), /"lockScreen"/u);
});

void test("a computer too old for the server calls it no more", async () => {
  const { desk, changed, pass } = await closed();
  desk.server.tooOld = new AppTooOld();
  await asksSite(desk, "Harbor Grid", "Designer");
  await changed();
  const { calls } = desk.state;
  await asksSite(desk, "Quay Side Press", "Editor");
  await changed();
  await pass();
  assert.equal(desk.state.calls, calls);
});

void test("a look that failed is said and made again", async () => {
  const { desk } = await closed();
  // The start of the app reads the phones once, and the look after it fails.
  const next = await deskOn(desk.server, desk.data);
  const { state, changed, pass } = lockScreensOn({ ...next, workspace: broken(next) });
  await changed();
  assert.equal(state.failures.length, 1);
  assert.deepEqual(await pass(), [MINUTE]);
  assert.equal(passedOn(next).length, 1);
  assert.equal(state.failures.length, 1);
});

/** The workspace of `desk`, whose database is locked for the first question. */
function broken({ workspace }: Desk): Desk["workspace"] {
  let refused = false;
  return (asks) => {
    if (refused) return workspace(asks);
    refused = true;
    return Promise.reject(new Error("The database is locked."));
  };
}
