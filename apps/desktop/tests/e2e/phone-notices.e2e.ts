// Notifications on a phone whose app is closed (ARCHITECTURE §8), through a stand-in of ApplyCalm's
// own server: a scripted phone hands over the way to it and goes, and the server hears what waits.
// The AI is the scripted stand-in. Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-notices
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { NotPassedOn } from "@applycalm/server-contract/refusals";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { handedAs, standsAs } from "../lock-screen-handed.ts";
import { PHONE_NOTICE_FILE } from "../../src/main/phone-notice-file.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  openSettings,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { closeForms } from "./approval-steps.ts";
import { turnsIn } from "./fill-steps.ts";
import { fitCard, importCvs } from "./fit-steps.ts";
import { JOB, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { personOn } from "./phone-person.ts";
import { accessChoice, HERE, pairOne, phoneRow } from "./phone-steps.ts";
import { registers, startServer } from "./server-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const [forms, { server, address, close }] = await Promise.all([startFormServer(), startServer()]);
after(async () => {
  await Promise.all([forms.close(), close()]);
  await closeForms();
});
const FORM = forms.pageUrl("greenhouse");
const NAME = "Rana’s phone";
const Shown = Schema.Struct({
  heading: Schema.String,
  rows: Schema.Array(
    Schema.Struct({ name: Schema.String, says: Schema.optionalKey(Schema.String) }),
  ),
  space: Schema.Struct({ s: Schema.Number }),
});
const readShown = Schema.decodeUnknownSync(Schema.fromJsonString(Shown));

void test(
  "a phone that turned notifications on is told by name what waits once its app is closed",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("phone-notices");
    writeFileSync(
      fakeHarnessFile(folder),
      `${JSON.stringify({ turns: turnsIn("en", FORM, []) })}\n`,
    );
    const start = { ...HERE, APPLYCALM_SERVER: address };
    const app = await startApp(folder, { language: "en", appearance: "light" }, start);
    try {
      const { page } = app;
      const { phone } = await pairOne(page, say, folder, NAME);
      const row = phoneRow(page, NAME);
      assert.equal(await row.getByText(say("settings.phones.noticesOn")).count(), 0);
      const way = { ...(await registers(address)), language: "ar" };
      const answer = await personOn(phone).call("setNotices", way);
      assert.deepEqual(answer.done && answer.value, { reached: true });
      const inArabic = messagesOf("ar");
      const about = { role: JOB.role, company: JOB.company };
      const first = { title: inArabic("notice.phoneOn"), body: inArabic("notice.phoneOnHelp") };
      assert.deepEqual(server.notices, [{ phone: way.phone, ...first, replaces: "on" }]);
      await shown(row.getByText(say("settings.phones.noticesOn")));
      assert.ok(existsSync(join(folder, PHONE_NOTICE_FILE)));

      phone.leave();
      await shown(row.getByText(/^Last connected/u));
      await page.goto("applycalm://app/index.html#workspace/new");
      await importCvs(page);
      await send(page, say, FORM);
      const card = await siteCard(page, say, FORM);
      const waits = await until("notice", () => server.notices[1]);
      const application = shownId(page);
      const body = inArabic("notice.about", about);
      assert.deepEqual(waits, {
        phone: way.phone,
        title: inArabic("notice.site"),
        body,
        application,
        replaces: `application-${application}`,
      });

      // The computer goes offline, and Settings says that the next one did not get through.
      await close();
      await card.getByRole("button", { name: say("site.confirm") }).click();
      await fitCard(page, say);
      await openSettings(page, "phones");
      await shown(row.getByText(say("settings.phones.noticesFailing")));
      assert.equal(server.notices.length, 2);
      await accessChoice(page, say, "off").click();
      await shown(row.getByText(say("settings.phones.noticesOff")));
      assert.equal(await row.getByText(say("settings.phones.noticesFailing")).count(), 0);
      assert.deepEqual(
        [...server.versions].toSorted((one, other) => one.localeCompare(other)),
        ["0.0.1"],
      );
    } finally {
      await app.close();
    }
  },
);

void test(
  "the lock screen of a phone whose app is closed says what waits, until Phone access is off",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const own = await startServer();
    const folder = freshFolder("phone-lock-screen");
    writeFileSync(
      fakeHarnessFile(folder),
      `${JSON.stringify({ turns: turnsIn("en", FORM, []) })}\n`,
    );
    const start = { ...HERE, APPLYCALM_SERVER: own.address };
    let app = await startApp(folder, { language: "en", appearance: "light" }, start);
    const { lockScreens, ended, refuses } = own.server;
    /** The first status that asks the person for this, once the server passed it on. */
    const asks = (says: string) =>
      until(says, () =>
        lockScreens
          .map(({ shows, status, news }) => ({ status, news, ...readShown(shows) }))
          .find(({ rows }) => rows[0]?.says === says),
      );
    try {
      const { page } = app;
      const { phone } = await pairOne(page, say, folder, NAME);
      await page.goto("applycalm://app/index.html#workspace/new");
      await importCvs(page);
      await send(page, say, FORM);
      const card = await siteCard(page, say, FORM);
      const way = { ...(await registers(own.address, standsAs("one"))), language: "en" };
      const handed = { ...way, lockScreen: handedAs("one") };
      const answer = await personOn(phone).call("setNotices", handed);
      assert.deepEqual(answer.done && answer.value, { reached: true });
      // The phone's own app shows it while it is open.
      assert.deepEqual(lockScreens, []);
      phone.leave();
      const about = { status: "one", heading: `Needs you: \u2068${JOB.company}\u2069` };
      const { rows, ...first } = await asks("Confirm the site");
      assert.deepEqual(first, { ...about, news: true, space: { s: 8 } });
      assert.equal(rows[0]?.name, JOB.role);
      await card.getByRole("button", { name: say("site.confirm") }).click();
      await fitCard(page, say);
      const { rows: _next, ...second } = await asks("Choose a CV");
      assert.deepEqual(second, { ...about, news: true, space: { s: 8 } });
      await openSettings(page, "phones");
      refuses.push(new NotPassedOn());
      await accessChoice(page, say, "off").click();
      await until("a first try", () => (refuses.length === 0 ? true : undefined));
      assert.deepEqual(ended, []);
      // The app quits before its next try, so its next start takes the status off.
      await app.close();
      app = await startApp(folder, { language: "en", appearance: "light" }, start);
      const status = { phone: way.phone, status: "one" };
      assert.deepEqual(await until("the end", () => ended[0]), status);
    } finally {
      await app.close();
      await own.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
