// The app after its window closed, as the person chose in Settings (ARCHITECTURE §8): the agent goes
// on and tells them, and an icon opens the window or quits. A quit asks first while a filled form is
// open, and a shutdown asks nothing. A hidden run writes its icon, its boxes and its notifications to
// files (test-run.ts). Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts window-closed
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  openSettings,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { boxSays, heldIn, pressInBox } from "./box-file.ts";
import {
  AWAY,
  closeWindow,
  iconGone,
  iconOf,
  iconShown,
  NAMES,
  pressIcon,
  says,
} from "./close-steps.ts";
import { HAPPENED, SHUTS } from "./close-words.ts";
import {
  approveCv,
  handoff,
  read,
  tabPage,
  toCv,
  toFill,
  turnsIn,
  type,
  untilEnded,
} from "./fill-steps.ts";
import { JOB } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { told } from "./notice-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const FORM = forms.pageUrl("greenhouse");
const FILL = {
  calls: [read, type("First name *", "Rana"), handoff("ready_to_submit", "Read it, then submit.")],
};
const NEW = "applycalm://app/index.html#workspace/new";
const sent = () => forms.requests.filter((request) => request.submit);

void test(
  "with the switch on, the agent fills a form after the window closed, and a quit asks first",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("window-closed");
    writeFileSync(
      fakeHarnessFile(folder),
      `${JSON.stringify({ turns: turnsIn("en", FORM, [FILL]) })}\n`,
    );
    const settings = { language: "en", appearance: "light", keepAwake: false } as const;
    const app = await startApp(folder, settings, AWAY);
    try {
      const { page } = app;
      await openSettings(page, "general");
      const runs = page.getByRole("radiogroup", { name: say("settings.background.runs") });
      const on = (checked: boolean) =>
        runs.getByRole("radio", { name: say("settings.background.on"), exact: true, checked });
      await on(false).click();
      await shown(on(true));
      await page.goto(NEW);
      await toCv(page, say, FORM);
      await closeWindow(page);
      await pressInBox(folder, say("closing.title", NAMES), 0);
      await iconShown(folder);
      // Nothing holds the computer awake, unlike Phone access.
      const happened = await until("the hidden window", () => heldIn(folder, HAPPENED));
      assert.equal(happened, "hidden\n");
      const before = told(folder).length;

      await approveCv(page, say);
      await untilEnded(page, "ended");
      const about = say("notice.about", { role: JOB.role, company: JOB.company });
      const ready = await until("the notice", () => told(folder).slice(before).at(-1));
      assert.deepEqual(ready, { title: say("notice.ready"), body: about, sound: false });
      const name = tabPage(app, FORM).locator("#first_name");
      assert.equal(await name.inputValue(), "Rana");

      pressIcon(folder, "quit");
      await pressInBox(folder, say("quitting.titleForms", NAMES), "return");
      // The app goes on, and its window is back, so the person sees the form.
      await iconGone(folder);
      assert.equal(await name.inputValue(), "Rana");
      await closeWindow(page);
      await iconShown(folder);
      pressIcon(folder, "quit");
      await pressInBox(folder, say("quitting.titleForms", NAMES), 1);
      await app.quits();
      assert.deepEqual(sent(), []);
    } finally {
      await app.close();
    }
  },
);

void test(
  "with the switch off, a close asks before it loses a filled form, and a shutdown asks nothing",
  LIMIT,
  async () => {
    const say = messagesOf("ar");
    const folder = freshFolder("window-closed-off");
    writeFileSync(
      fakeHarnessFile(folder),
      `${JSON.stringify({ turns: turnsIn("ar", FORM, [FILL]) })}\n`,
    );
    const app = await startApp(folder, { language: "ar", appearance: "dark" }, AWAY);
    try {
      const { page } = app;
      await page.goto(NEW);
      await toFill(page, say, FORM);
      await untilEnded(page, "ended");
      await closeWindow(page);
      await pressInBox(folder, say("quitting.titleForms", NAMES), 0);
      await shown(page.locator("article").filter({ hasText: say("ready.filled") }), {
        timeout: STEP_MS,
      });
      assert.equal(iconOf(folder), undefined);
      await says(page, SHUTS);
      await app.quits();
      // Linux would else end the app in the middle of its quit.
      const held = heldIn(folder, HAPPENED)?.split("\n").includes("holds") ?? false;
      assert.equal(held, process.platform === "linux");
      assert.equal(boxSays(folder), undefined);
      assert.deepEqual(sent(), []);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
