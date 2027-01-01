// What stands on a phone's lock screen while its app is closed. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { setImmediate as turnOfLoop } from "node:timers/promises";
import { removePhone } from "@applycalm/core/paired-devices";
import { OLD_MS, RENEW_MS } from "@applycalm/core/phone-link/lock-screen";
import { AppTooOld, NotPassedOn, TokenGone, TooMany } from "@applycalm/server-contract/refusals";
import { DateTime } from "effect";
import { answerCard } from "../../../../packages/core/tests/site-card.ts";
import { PHONE_NOTICE_FILE } from "../../src/main/phone-notice-file.ts";
import { standsAs } from "../lock-screen-handed.ts";
import { lockScreensOn, showing } from "./phone-lock-screens-desk.ts";
import { asksSite, type Desk, deskOn, HOST } from "./phone-notices-desk.ts";

const MINUTE = 60_000;
/** How long nothing waits or works before the status goes. */
const SETTLES_MS = 10_000;

/** What the server passed on to lock screens since the last look. */
const passedOn = ({ server }: Desk) =>
  server.lockScreens.splice(0).map(({ status, shows, news }) => ({ status, shows, news }));

const endedOn = ({ server }: Desk) => server.ended.map(({ status }) => status);

/** The person removes the phone at the computer. */
async function removes({ workspace, notices }: Desk, phone: number) {
  await workspace(removePhone(phone));
  await notices.sweep();
}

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
  // The phone may have missed what came just before, so its first word counts as news.
  const one = await drawn();
  assert.match(one, /Needs you: .Orchard Lane.*Gardener.*Confirm the site.*"space"/u);
  assert.deepEqual(passedOn(desk), [{ status: "status-1", shows: one, news: true }]);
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
  const { desk, changed, passOne, drawn } = await closed();
  await asksSite(desk, "Harbor Grid", "Designer");
  await changed();
  passedOn(desk);
  assert.equal(await passOne(), RENEW_MS);
  assert.deepEqual(passedOn(desk), []);
  assert.equal(await passOne(), RENEW_MS);
  const again = { status: "status-1", shows: await drawn(), news: false };
  assert.deepEqual(passedOn(desk), [again]);
});

void test("it goes once nothing waits and nothing works, and is not called again", async () => {
  const { desk, application, changed, pass, state } = await closed();
  assert.match(inFile(desk), /"lockScreen"/u);
  await desk.workspace(answerCard(application, { domain: HOST, confirmed: true }));
  await changed();
  assert.deepEqual(desk.server.ended, []);
  assert.deepEqual(await pass(), [RENEW_MS, SETTLES_MS]);
  assert.deepEqual(passedOn(desk), []);
  assert.deepEqual(endedOn(desk), ["status-1"]);
  assert.doesNotMatch(inFile(desk), /"lockScreen"/u);
  await asksSite(desk, "Harbor Grid", "Designer");
  await changed();
  await pass();
  assert.deepEqual(passedOn(desk), []);
  // The way for notifications stays.
  assert.equal((await desk.notices.standing()).size, 1);
  assert.deepEqual(state.failures, []);
});

void test("it stays where the agent goes on a moment after the person's answer", async () => {
  const { desk, application, changed, pass, drawn } = await closed();
  await desk.workspace(answerCard(application, { domain: HOST, confirmed: true }));
  await changed();
  await asksSite(desk, "Harbor Grid", "Designer");
  await changed();
  assert.deepEqual(passedOn(desk), [{ status: "status-1", shows: await drawn(), news: true }]);
  // Later, nothing waits for a moment once more.
  assert.deepEqual(await pass(), [RENEW_MS, SETTLES_MS, RENEW_MS]);
  assert.deepEqual(desk.server.ended, []);
});

void test("one whose phone app opens as the computer is about to take it off stays", async () => {
  const { desk, phone, application, state, changed, pass } = await closed();
  await desk.workspace(answerCard(application, { domain: HOST, confirmed: true }));
  await changed();
  const { read } = state;
  const answer = Promise.withResolvers<void>();
  state.slow = answer.promise;
  const passed = pass();
  while (state.read === read) await turnOfLoop();
  state.here.add(phone.id);
  answer.resolve();
  await passed;
  assert.deepEqual(desk.server.ended, []);
  assert.match(inFile(desk), /"lockScreen"/u);
});

void test("it goes as the person turns Phone access off", async () => {
  const { desk, state, changed } = await closed();
  state.turnedOff = true;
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
  state.turnedOff = true;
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

void test("a removed phone keeps no name on its lock screen, also where that takes a second try", async () => {
  const { desk, phone, changed, pass } = await closed();
  desk.server.refuses.push(new NotPassedOn());
  await removes(desk, phone.id);
  await changed();
  assert.equal(desk.server.ended.length, 0);
  assert.deepEqual(await pass(), [RENEW_MS, MINUTE]);
  assert.equal(desk.server.ended.length, 1);
  await changed();
  assert.equal(desk.server.ended.length, 1);
});

void test("nor does one that was removed before the computer told it anything", async () => {
  const desk = await deskOn();
  const phone = await showing(desk);
  await asksSite(desk, "Orchard Lane", "Gardener");
  const { state, changed } = lockScreensOn(desk);
  state.here.add(phone.id);
  await changed();
  // The phone lies somewhere without internet, and its connection counts as open for a while.
  await removes(desk, phone.id);
  state.here.delete(phone.id);
  await changed();
  assert.deepEqual(passedOn(desk), []);
  assert.equal(desk.server.ended.length, 1);
});

void test("nor does one that was removed while the computer still waited to hear of another phone", async () => {
  const { desk, lockScreens } = await closed();
  const { calls } = desk.state;
  const answer = Promise.withResolvers<void>();
  desk.state.slow = answer.promise;
  await asksSite(desk, "Harbor Grid", "Designer");
  lockScreens.changed();
  while (desk.state.calls === calls) await turnOfLoop();
  desk.state.slow = Promise.resolve();
  const other = await showing(desk, "status-9");
  await removes(desk, other.id);
  answer.resolve();
  await lockScreens.idle();
  assert.deepEqual(endedOn(desk), ["status-9"]);
});

void test("an end does not wait until a change that did not get through is due again", async () => {
  const { desk, phone, changed } = await closed();
  desk.server.refuses.push(new NotPassedOn());
  await asksSite(desk, "Harbor Grid", "Designer");
  await changed();
  await removes(desk, phone.id);
  await changed();
  assert.deepEqual(endedOn(desk), ["status-1"]);
});

void test("it goes on where Apple reaches the phone with no notification any more", async () => {
  const { desk, phone, changed, drawn } = await closed();
  await phone.says({ notices: null, lockScreen: standsAs("status-1") });
  const application = await asksSite(desk, "Harbor Grid", "Designer");
  await desk.changed(application);
  await changed();
  assert.deepEqual(passedOn(desk), [{ status: "status-1", shows: await drawn(), news: true }]);
});

void test("a phone removed while the computer reads the applications hears no name of them", async () => {
  const { desk, phone, state, lockScreens } = await closed();
  await asksSite(desk, "Harbor Grid", "Designer");
  const { read } = state;
  const answer = Promise.withResolvers<void>();
  state.slow = answer.promise;
  lockScreens.changed();
  while (state.read === read) await turnOfLoop();
  await removes(desk, phone.id);
  answer.resolve();
  await lockScreens.idle();
  assert.deepEqual(passedOn(desk), []);
  assert.equal(desk.server.ended.length, 1);
});

void test("a phone that wants no more notifications keeps the status its own app shows", async () => {
  const { desk, phone, changed } = await closed();
  await desk.notices.set(null, phone.asker);
  await changed();
  assert.deepEqual(desk.server.ended, []);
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
  assert.deepEqual(passedOn(next), [{ status: "status-1", shows: await drawn(), news: true }]);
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
  assert.deepEqual(passedOn(desk), [{ status: "status-1", shows: await drawn(), news: true }]);
});

void test("a status that was still being kept as the phone's app closed is told too", async () => {
  const { desk, phone, lockScreens, drawn } = await closed();
  await phone.shows("status-2");
  assert.equal(desk.server.notices.length, 0);
  await lockScreens.idle();
  assert.deepEqual(passedOn(desk), [{ status: "status-2", shows: await drawn(), news: true }]);
});

void test("the end of the status before leaves the one the phone hands over meanwhile", async () => {
  const { desk, phone, state, lockScreens } = await closed();
  const { calls } = desk.state;
  const answer = Promise.withResolvers<void>();
  desk.state.slow = answer.promise;
  state.turnedOff = true;
  lockScreens.changed();
  while (desk.state.calls === calls) await turnOfLoop();
  desk.state.slow = Promise.resolve();
  state.turnedOff = false;
  await phone.shows("status-2");
  answer.resolve();
  await lockScreens.idle();
  assert.match(inFile(desk), /"status-2"/u);
  assert.deepEqual([desk.server.ended.length, passedOn(desk)[0]?.status], [1, "status-2"]);
});

void test("the phone hears which status the computer took off, and not of one that was swiped away", async () => {
  const { desk, phone, state, changed } = await closed();
  const { way, asker } = phone;
  state.turnedOff = true;
  await changed();
  assert.deepEqual(await desk.notices.set(way, asker), { reached: true, tookOff: "status-1" });
  state.turnedOff = false;
  await phone.shows("status-2");
  await phone.says({ lockScreen: null });
  await changed();
  assert.doesNotMatch(inFile(desk), /"lockScreen"/u);
  assert.deepEqual(await desk.notices.set(way, asker), { reached: true, tookOff: "status-1" });
});

void test("it hears so after a restart too, and where the answer to the end was lost", async () => {
  const { desk, phone, state, changed, pass } = await closed();
  const { way, asker } = phone;
  // Apple took it away, and the server forgot it, but the computer heard nothing of that.
  desk.server.refuses.push(new NotPassedOn(), new TokenGone());
  state.turnedOff = true;
  await changed();
  await pass();
  const next = await deskOn(desk.server, desk.data);
  assert.deepEqual(await next.notices.set(way, asker), { reached: true, tookOff: "status-1" });
});

void test("a computer too old for the server calls it no more, and says so", async () => {
  const { desk, phone, changed, pass } = await closed();
  desk.server.tooOld = new AppTooOld();
  await asksSite(desk, "Harbor Grid", "Designer");
  await changed();
  const { calls } = desk.state;
  await asksSite(desk, "Quay Side Press", "Editor");
  await changed();
  await pass();
  assert.deepEqual([...(await desk.notices.standing())], [[phone.id, "outdated"]]);
  const told = await desk.notices.set(phone.way, phone.asker);
  assert.deepEqual(told, { reached: false, outdated: true });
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
