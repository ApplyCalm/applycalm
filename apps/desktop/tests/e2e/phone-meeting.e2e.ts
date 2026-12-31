// A phone on another network reaches this computer through a stand-in of ApplyCalm's own server
// (ARCHITECTURE §8): the person turns the way on in Settings, the phone keeps its key at home and
// comes in from elsewhere, and Off cuts it off. Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-meeting
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdirSync, rmdirSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { test } from "node:test";
import { MEET_CLOSED } from "@applycalm/server-contract/meeting";
import type { Page } from "playwright-core";
import { meetingPlace } from "../meeting-place.ts";
import { callsFrom, endsFor, keeps, welcomed } from "../phone-at-server.ts";
import { freshFolder, LIMIT, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";
import { accessChoice, HERE, pairOne, phoneRow } from "./phone-steps.ts";

const neverInFront = watchFront();
const NAMES = { en: "هاتف رنا", ar: "Rana's phone (2)" } as const;

const awayChoice = (page: Page, say: Say, choice: "on" | "off") =>
  page
    .getByRole("radiogroup", { name: say("settings.phones.away") })
    .getByRole("radio", { name: say(`settings.phones.${choice}`), exact: true });

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a phone that was home once connects from elsewhere, until the person says Off`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const name = NAMES[language];
      const folder = freshFolder(`phone-meeting-${language}`);
      const place = await meetingPlace();
      const start = { ...HERE, APPLYCALM_SERVER: place.address };
      const app = await startApp(folder, { language, appearance: "light" }, start);
      try {
        const { page } = app;
        const { phone: home, invite } = await pairOne(page, say, folder, name);
        const row = phoneRow(page, name);
        assert.equal(await awayChoice(page, say, "off").isChecked(), true);
        assert.equal(await row.getByText(say("settings.phones.awayNotYet")).count(), 0);

        await awayChoice(page, say, "on").click();
        const { meet } = await welcomed(home);
        await shown(row.getByText(say("settings.phones.awayNotYet")));
        const key = await keeps(home, meet);
        await shown(row.getByText(say("settings.phones.awayReady")));
        await place.computer();
        home.leave();
        await shown(row.getByText(say("settings.phones.here")), { state: "detached" });

        const phone = callsFrom(place, { key, own: home.own, invite });
        assert.deepEqual(await phone.next(), { type: "opened" });
        await welcomed(phone);
        await shown(row.getByText(say("settings.phones.here")));

        await awayChoice(page, say, "off").click();
        await endsFor(phone);
        await shown(row.getByText(say("settings.phones.here")), { state: "detached" });
        assert.equal(place.waiting(), 0);
        assert.deepEqual(await callsFrom(place, { key, own: home.own, invite }).next(), {
          type: "closed",
        });
      } finally {
        await app.close();
        await place.close();
      }
    },
  );

void test(
  "Settings says when another computer has this one's place, when no server answers and when Off is not saved",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("phone-meeting-trouble");
    const place = await meetingPlace();
    const settings = { language: "en", appearance: "dark" } as const;
    const start = { ...HERE, APPLYCALM_SERVER: place.address };
    const app = await startApp(folder, settings, start);
    try {
      const { page } = app;
      const { phone } = await pairOne(page, say, folder, "Rana’s phone");
      await awayChoice(page, say, "on").click();
      await keeps(phone, (await welcomed(phone)).meet);
      const { socket } = await place.computer();
      socket.close(MEET_CLOSED.replaced);
      const replaced = page.getByText(say("settings.phones.awayReplaced"));
      await shown(replaced);

      // Off and On again, as the text says, comes with a new key.
      await awayChoice(page, say, "off").click();
      await shown(replaced, { state: "detached" });
      assert.equal((await welcomed(phone)).meet, null);
      await awayChoice(page, say, "on").click();
      await keeps(phone, (await welcomed(phone)).meet);
      await place.computer();
      await place.close();
      await shown(page.getByText(say("settings.phones.awayNoServer")), { timeout: STEP_MS });

      const inTheWay = join(folder, "settings.json.next");
      mkdirSync(inTheWay);
      await awayChoice(page, say, "off").click();
      await shown(page.getByText(say("settings.phones.awayNotSaved")));
      assert.equal(await page.getByText(say("settings.phones.failed")).count(), 0);
      const choices = [awayChoice(page, say, "on"), awayChoice(page, say, "off")];
      assert.deepEqual(await Promise.all(choices.map((one) => one.isChecked())), [false, false]);
      rmdirSync(inTheWay);
      // The way comes back at the next start, so the page says so with Phone access off too.
      await accessChoice(page, say, "off").click();
      await shown(page.getByText(say("settings.phones.here")), { state: "detached" });
      await shown(page.getByText(say("settings.phones.awayNotSaved")));
      await awayChoice(page, say, "off").click();
      await shown(page.getByText(say("settings.phones.awayNotSaved")), { state: "detached" });
      assert.equal(await awayChoice(page, say, "off").isChecked(), true);
    } finally {
      await app.close();
      await place.close();
    }
  },
);

void test(
  "with a port taken at home, Settings says that phones connect through the server while it answers",
  LIMIT,
  async () => {
    const say = messagesOf("ar");
    const folder = freshFolder("phone-meeting-port");
    const other = createServer().unref();
    other.listen(0, "::1");
    await once(other, "listening");
    const at = other.address();
    assert.ok(typeof at === "object" && at !== null);
    const place = await meetingPlace();
    const phones = { on: true, port: at.port };
    const app = await startApp(
      folder,
      { language: "ar", appearance: "light", phones },
      { APPLYCALM_PHONE_ADDRESSES: "127.0.0.1 ::1", APPLYCALM_SERVER: place.address },
    );
    try {
      const { page } = app;
      const { phone } = await pairOne(page, say, folder, "هاتف رنا");
      const none = page.getByText(say("settings.phones.portTakenPartly"));
      const through = page.getByText(say("settings.phones.portTakenPartlyServer"));
      await shown(none);
      await awayChoice(page, say, "on").click();
      await keeps(phone, (await welcomed(phone)).meet);
      await place.computer();
      await shown(through);
      assert.equal(await none.count(), 0);
      await place.close();
      await shown(page.getByText(say("settings.phones.awayNoServer")), { timeout: STEP_MS });
      await shown(none);
      assert.equal(await through.count(), 0);
    } finally {
      await app.close();
      await place.close();
      other.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
