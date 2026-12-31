// Notifications on a phone whose app is closed (ARCHITECTURE §8), through a stand-in of ApplyCalm's
// own server: a scripted phone hands over the way to it and goes, and the server hears what waits.
// The AI is the scripted stand-in. Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-notices
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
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

void test("the app never came to the front while the tests ran", neverInFront);
