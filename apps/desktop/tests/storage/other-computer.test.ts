// The other computer whose applications this one opens, against Phone access of a real one on a real
// socket. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { writeInvite } from "@applycalm/core/phone-link/invite";
import type { FromComputer } from "@applycalm/core/phone-link/messages";
import { LOOKS, OTHER_COMPUTER_FILE, OtherComputerLink } from "../../src/main/other-computer.ts";
import { computerKey } from "../../src/main/phone-key.ts";
import { SEES_MS } from "../../src/main/phone-notices.ts";
import { CHANNELS } from "../../src/shared/bridge.ts";
import { isOfTabs, type OtherComputer } from "../../src/shared/other-computer.ts";
import { inTime } from "../scripted-phone.ts";
import { testFolder } from "./folder.ts";
import { longMessage } from "./long-message.ts";
import { asking, type Desk, newInvite, shows, withPhones } from "./phone-desk.ts";

const root = testFolder("other-computer");
const FORM = { id: 61, title: "Apply", address: "https://harbour.example/apply" };
const MOVES = { canGoBack: false, canGoForward: false, loading: false };
const SAID = {
  type: "browserState",
  tabs: [{ ...FORM, application: "7" }],
  shown: [{ tab: FORM.id, ...MOVES }],
};
/** The other computer with the form of application 7 open. */
function opensForm({ live }: Desk): void {
  tabOwners.bindPrimary(FORM.id, 7);
  const tabs = [{ ...FORM, visit: 1 }];
  const state = { title: "", address: "", look: "system", shown: 0, tabs, ...MOVES } as const;
  live.tabs = [{ application: 7, state }];
}
const links: OtherComputerLink[] = [];
// A test that fails before its own quit must not keep the run open.
after(() => Promise.all(links.map((link) => link.quit())));

/** ApplyCalm on a second computer, with the folder `data` of its own. */
function second(data = mkdtempSync(join(root, "data-"))) {
  let news = Promise.withResolvers<void>();
  const told = () => {
    news.resolve();
    news = Promise.withResolvers();
  };
  const heard: FromComputer[] = [];
  const link = new OtherComputerLink({
    data,
    name: "Kitchen Mac",
    changed: told,
    heard: (message) => {
      heard.push(message);
      told();
    },
  });
  links.push(link);
  const until = async <T>(fits: (view: OtherComputer) => T | undefined): Promise<T> => {
    for (;;) {
      const { promise } = news;
      const found = fits(link.view());
      if (found !== undefined) return found;
      await inTime(promise);
    }
  };
  return { link, data, heard, until, file: join(data, OTHER_COMPUTER_FILE) };
}
type Second = ReturnType<typeof second>;

const open = (view: OtherComputer) =>
  view.state === "paired" && view.connection === "open" && view.waiting !== undefined
    ? view
    : undefined;

const failed = (view: OtherComputer) => (view.state === "pairingFailed" ? view : undefined);

/** Pairs `here` with the computer of `desk`, whose person presses Allow. */
async function pairs(desk: Desk, here: Second) {
  await here.link.start();
  assert.equal(await here.link.pair(` ${writeInvite(await newInvite(desk))}\n`), "started");
  const { ask, name, digits } = await asking(desk);
  const shown = await here.until((view) => (view.state === "pairing" ? view.digits : undefined));
  assert.deepEqual([name, shown], ["Kitchen Mac", digits]);
  await desk.access.answer(ask, true);
  return here.until(open);
}

void test("It pairs by the other computer's code as a phone does, and keeps the key for itself", () =>
  withPhones(async (desk) => {
    const here = second();
    assert.deepEqual(here.link.view(), { state: "starting" });
    const view = await pairs(desk, here);
    assert.deepEqual(view.waiting, []);
    assert.equal(view.host, "127.0.0.1");
    assert.equal(statSync(here.file).mode & 0o777, 0o600);
  }));

void test("It calls the computer it kept as the app starts again", () =>
  withPhones(async (desk) => {
    const before = second();
    await pairs(desk, before);
    await before.link.quit();
    const here = second(before.data);
    await here.link.start();
    await here.until(open);
  }));

void test("It asks the other computer, and hears what changes there", () =>
  withPhones(async (desk) => {
    const here = second();
    desk.calls.serve(CHANNELS.listApplications, async () => []);
    await pairs(desk, here);
    desk.access.jobChanged(7);
    const heard = await here.until(() => here.heard.find(({ type }) => type === "jobChanged"));
    assert.deepEqual(heard, { type: "jobChanged", application: "7" });
    const answer = await here.link.ask("listApplications", { after: null });
    assert.deepEqual(answer, { state: "done", value: { applications: [], total: 0, more: false } });
  }));

void test("It keeps what was said last of the tabs there, for each connection apart", () =>
  withPhones(async (desk) => {
    const here = second();
    opensForm(desk);
    await pairs(desk, here);
    assert.deepEqual(await here.until(() => here.link.tabs()), { opened: 1, said: SAID });

    // No page is behind the tab in this test.
    here.link.tell({ type: "watch", tab: FORM.id, width: 900, height: 700 });
    const none = await here.until(() => here.heard.find(({ type }) => type === "unwatched"));
    assert.deepEqual([none, isOfTabs(none)], [{ type: "unwatched", tab: FORM.id }, true]);

    here.link.sleeps();
    assert.deepEqual([here.link.tabs(), here.link.opened()], [undefined, 1]);
    // It goes nowhere, and nothing throws.
    here.link.tell({ type: "unwatch" });
    await here.link.callAgain();
    await here.until(open);
    assert.deepEqual(await here.until(() => here.link.tabs()), { opened: 2, said: SAID });
  }));

void test("It says when nobody looks at this computer, so the phone is told of what waits", () =>
  withPhones(async (desk) => {
    const here = second();
    await pairs(desk, here);
    const heard = async (now: boolean) => {
      here.link.looks(now);
      // The other computer takes one call after the other, so it has that one by this answer.
      await here.link.ask("getJob", "1");
      return desk.access.anyHere;
    };
    assert.deepEqual(
      [await heard(true), await heard(false), await heard(true)],
      [true, false, true],
    );
    await heard(false);
    await here.link.quit();
    await here.link.callAgain();
    await here.until(open);
    await heard(false);
    assert.equal(desk.access.anyHere, false);
  }));

void test("It says so before the other computer decides whether to tell the phone", () => {
  // The last key was pressed just as something began to wait there.
  assert.ok(LOOKS.idleS * 1000 + LOOKS.everyMs < SEES_MS);
});

void test("Cancel while the code is still being checked asks the other computer nothing", () =>
  withPhones(async (desk) => {
    const here = second();
    await here.link.start();
    const pairing = here.link.pair(writeInvite(await newInvite(desk)));
    here.link.stopPairing();
    await pairing;
    assert.deepEqual(here.link.view(), { state: "alone", removed: false });
  }));

void test("Quitting while the other computer asks about this one ends the request there", () =>
  withPhones(async (desk) => {
    const here = second();
    await here.link.start();
    await here.link.pair(writeInvite(await newInvite(desk)));
    await asking(desk);
    await here.link.quit();
    await desk.until(shows("gone"));
    assert.equal(statSync(here.file, { throwIfNoEntry: false }), undefined);
  }));

void test("A second code changes nothing while the other computer asks about this one", () =>
  withPhones(async (desk) => {
    const here = second();
    await here.link.start();
    const code = writeInvite(await newInvite(desk));
    await here.link.pair(code);
    const { ask } = await asking(desk);
    await here.link.pair(code);
    await desk.access.answer(ask, true);
    await here.until(open);
  }));

void test("Coming back to the window calls no computer again whose code failed", async () => {
  const here = second();
  await here.link.start();
  const { publicKey } = await computerKey(mkdtempSync(join(root, "data-")));
  await withPhones(async (desk) => {
    const { code } = await newInvite(desk);
    // Nothing listens at port 1.
    await here.link.pair(writeInvite({ hosts: ["127.0.0.1"], port: 1, key: publicKey, code }));
    assert.deepEqual(await here.until(failed), { state: "pairingFailed", why: "unreachable" });
    here.link.atWindow();
    assert.ok(failed(here.link.view()));
  });
});

void test("A code changes nothing while it has another computer", () =>
  withPhones(async (desk) => {
    const here = second();
    await pairs(desk, here);
    await here.link.pair(writeInvite(await newInvite(desk)));
    assert.equal(here.link.view().state, "paired");
  }));

void test("It hangs up as this computer goes to sleep, and calls again once it is awake", () =>
  withPhones(async (desk) => {
    const here = second();
    await pairs(desk, here);
    here.link.sleeps();
    assert.equal(open(here.link.view()), undefined);
    await here.link.callAgain();
    await here.until(open);
  }));

void test("It calls after a sleep also where its file could not be read before", () =>
  withPhones(async (desk) => {
    const before = second();
    await pairs(desk, before);
    await before.link.quit();
    const kept = readFileSync(before.file, "utf8");
    const here = second(before.data);
    writeFileSync(here.file, "{");
    await here.link.start();
    here.link.sleeps();
    writeFileSync(here.file, kept);
    await here.link.callAgain();
    await here.until(open);
  }));

void test("It takes no longer message than the connection has, whatever an address sends", async () => {
  const here = second();
  await here.link.start();
  const { closed, port } = await longMessage();
  const { publicKey } = await computerKey(mkdtempSync(join(root, "data-")));
  await withPhones(async (desk) => {
    const { code } = await newInvite(desk);
    await here.link.pair(writeInvite({ hosts: ["127.0.0.1"], port, key: publicKey, code }));
    assert.equal(await inTime(closed), 1009);
  });
});

void test("It refuses a text that is no code, and the code of this computer itself", async () => {
  const here = second();
  await here.link.start();
  assert.equal(await here.link.pair("Read the ad at example.com"), "notCode");
  const { publicKey } = await computerKey(here.data);
  const invite = { hosts: ["127.0.0.1"], port: 4000, key: publicKey };
  await withPhones(async (desk) => {
    const { code } = await newInvite(desk);
    assert.equal(await here.link.pair(writeInvite({ ...invite, code })), "own");
  });
  assert.deepEqual(here.link.view(), { state: "alone", removed: false });
});

void test("It forgets the other computer, and its key goes from the disk", () =>
  withPhones(async (desk) => {
    const here = second();
    await pairs(desk, here);
    await here.link.forget();
    assert.deepEqual(here.link.view(), { state: "alone", removed: false });
    assert.equal(statSync(here.file, { throwIfNoEntry: false }), undefined);
  }));

void test("It says that a damaged file can't be read, and forgets it when asked", async () => {
  const here = second();
  writeFileSync(here.file, "{");
  await here.link.start();
  assert.deepEqual(here.link.view(), { state: "unreadable" });
  await here.link.forget();
  await here.link.callAgain();
  assert.deepEqual(here.link.view(), { state: "alone", removed: false });
});
