// The window closed while Phone access is on (ARCHITECTURE §8): a scripted phone still answers a
// question and comes back after its connection drops, a second start and the icon open the window
// with everything in place, and the icon quits. The AI is the scripted stand-in, and a hidden run
// writes its icon to a file (test-run.ts). Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-away
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { NeedsYou } from "@applycalm/core/phone-link/messages";
import { scriptedPhone, type ScriptedPhone } from "../scripted-phone.ts";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  openSettings,
  runSecondCopy,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { asking, closeForms, on as offers, press } from "./approval-steps.ts";
import { boxSays, heldIn } from "./box-file.ts";
import { AWAY, closeWindow, firstClose, iconOf, iconShown, NAMES, says } from "./close-steps.ts";
import { DOCK, FULL, HAPPENED, LEFT, TAILSCALE } from "./close-words.ts";
import { tabPage, toFill, turnsIn, untilEnded } from "./fill-steps.ts";
import { JOB, shownId } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { told, untilTold } from "./notice-steps.ts";
import { accessChoice, pairOne } from "./phone-steps.ts";
import { pickMode } from "./step-mode.ts";
import { ANSWER, ANSWERED_TURN, ASK_TURN, WHY } from "./question-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
  await closeForms();
});
const FORM = forms.pageUrl("greenhouse");

const iconGone = (folder: string) =>
  until("end of the icon", () => iconOf(folder) === undefined || undefined);
const pressIcon = (folder: string, item: "open" | "quit") =>
  writeFileSync(join(folder, "icon-press"), item);

/** Hears the phone out until something waits on the person for `kind`, and gives it. */
async function waitsFor(phone: ScriptedPhone, kind: NeedsYou["waiting"][number]["kind"]) {
  for (;;) {
    const heard = await phone.next();
    assert.notEqual(heard.type, "closed");
    const first = heard.type === "needsYou" ? heard.waiting[0] : undefined;
    if (first?.kind === kind) return first.application;
  }
}

async function answersQuestion(phone: ScriptedPhone, application: string): Promise<void> {
  const input = { application, number: 1, text: ANSWER, save: false };
  await phone.send({ type: "call", id: 1, name: "answerQuestion", input });
  for (;;) {
    const heard = await phone.next();
    assert.notEqual(heard.type, "closed");
    if (heard.type !== "answer") continue;
    assert.deepEqual(heard.done && heard.value, { kept: true });
    return;
  }
}

void test(
  "with the window closed a phone drops, comes back and answers, and the window opens on the filled form",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("phone-away");
    const turns = turnsIn("en", FORM, [ASK_TURN, ANSWERED_TURN]);
    writeFileSync(fakeHarnessFile(folder), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(folder, { language: "en", appearance: "light" }, AWAY);
    try {
      const { page } = app;
      const { phone, invite } = await pairOne(page, say, folder, "Rana’s phone");
      await page.goto("applycalm://app/index.html#workspace/new");
      await toFill(page, say, FORM, "question");
      await untilEnded(page, "ended");
      const at = page.url();
      await firstClose(page, say, folder, 0);
      const items = [say("closing.open", NAMES), say("menu.quit", NAMES)];
      assert.equal(await iconShown(folder), items.join("\n"));

      phone.leave();
      const again = scriptedPhone(invite, phone.own);
      const application = await waitsFor(again, "question");
      await answersQuestion(again, application);
      // The agent goes on by itself: it types the answer and hands the form over.
      assert.equal(await waitsFor(again, "ready"), application);
      assert.ok(iconOf(folder));

      // The person starts the app again, as a click on it in the Applications folder does.
      assert.equal(await runSecondCopy(folder), 0);
      await iconGone(folder);
      assert.equal(page.url(), at);
      const card = page.locator("article");
      await shown(card.filter({ hasText: say("ready.filled") }), { timeout: STEP_MS });
      await shown(card.filter({ hasText: WHY }).getByText(ANSWER));
      assert.equal(await tabPage(app, FORM).locator("#question_why").inputValue(), ANSWER);

      // The app has said once what closing does.
      await closeWindow(page);
      await iconShown(folder);
      pressIcon(folder, "open");
      await iconGone(folder);
      await closeWindow(page);
      await iconShown(folder);
      assert.equal(boxSays(folder), undefined);
      pressIcon(folder, "quit");
      await app.quits();
      assert.deepEqual(
        forms.requests.filter((request) => request.submit),
        [],
      );
    } finally {
      await app.close();
    }
  },
);

void test(
  "a step that waits for a yes with the window closed says so, and a press opens it on the card",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("phone-away-step");
    const turns = turnsIn("en", FORM, [ASK_TURN, ANSWERED_TURN]);
    writeFileSync(fakeHarnessFile(folder), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(folder, { language: "en", appearance: "light" }, AWAY);
    try {
      const { page } = app;
      const { phone } = await pairOne(page, say, folder, "Rana’s phone");
      await page.goto("applycalm://app/index.html#workspace/new");
      await toFill(page, say, FORM, "question");
      await untilEnded(page, "ended");
      await pickMode(page, say, "ask");
      const id = shownId(page);
      await openSettings(page, "phones");
      await firstClose(page, say, folder, 0);
      await iconShown(folder);
      const before = told(folder).length;
      await answersQuestion(phone, await waitsFor(phone, "question"));
      await untilTold(folder, before + 1);
      const about = say("notice.about", { role: JOB.role, company: JOB.company });
      const notice = { title: say("notice.approval"), body: about, sound: false };
      assert.deepEqual(told(folder).slice(before), [notice]);
      assert.ok(iconOf(folder));

      writeFileSync(join(folder, "notice-press"), id);
      await iconGone(folder);
      await shownWhen(page, ({ hash }) => location.hash === hash, { hash: `#workspace/${id}` });
      const card = await asking(page, say("approval.steps"));
      await shown(card.getByText(ANSWER));
      assert.equal(await tabPage(app, FORM).locator("#question_why").inputValue(), "");
      await offers(card, say("approval.allowSteps"));
      await press(card, say("approval.allowSteps"));
      await shown(page.locator("article").filter({ hasText: say("ready.filled") }), {
        timeout: STEP_MS,
      });
      assert.equal(await tabPage(app, FORM).locator("#question_why").inputValue(), ANSWER);
    } finally {
      await app.close();
    }
  },
);

void test(
  "the computer stays awake while Phone access is on, and Off with the window closed quits",
  LIMIT,
  async () => {
    const say = messagesOf("ar");
    const folder = freshFolder("phone-away-off");
    const phones = { on: true };
    // The person's choice for the agent's work, which is not what the phones need.
    const settings = { language: "ar", appearance: "dark", phones, keepAwake: false } as const;
    const app = await startApp(folder, settings, AWAY);
    const happened = () => heldIn(folder, HAPPENED)?.trim().split("\n") ?? [];
    try {
      const { page } = app;
      await openSettings(page, "phones");
      const [on, off] = [accessChoice(page, say, "on"), accessChoice(page, say, "off")];
      await until("hold on the computer", () => happened().length > 0 || undefined);
      await off.click();
      await until("end of the hold", () => happened().includes("may sleep") || undefined);
      await on.click();
      await until("new hold", () => happened().length > 2 || undefined);
      await firstClose(page, say, folder, 0);
      await iconShown(folder);
      await says(page, DOCK);
      await iconGone(folder);
      await closeWindow(page);
      await iconShown(folder);
      const held = "prevent-app-suspension";
      assert.deepEqual(happened(), [held, "may sleep", held, "hidden", "hidden"]);
      await off.click();
      await app.quits();
      assert.equal(happened().at(-1), "may sleep");
    } finally {
      await app.close();
    }
  },
);

void test("a person who would rather quit does so from the box", LIMIT, async () => {
  const folder = freshFolder("phone-away-quit");
  const settings = { language: "en", appearance: "light", phones: { on: true } } as const;
  const app = await startApp(folder, settings, AWAY);
  try {
    await openSettings(app.page, "phones");
    await firstClose(app.page, messagesOf("en"), folder, 1);
    await app.quits();
    assert.equal(iconOf(folder), undefined);
  } finally {
    await app.close();
  }
  // Nobody closed the window without quitting yet, so the next close asks again.
  const again = await startApp(folder, undefined, AWAY);
  try {
    await openSettings(again.page, "phones");
    await firstClose(again.page, messagesOf("en"), folder, 0);
    await iconShown(folder);
  } finally {
    await again.close();
  }
});

void test("a window opened again as it leaves the full screen stays", LIMIT, async () => {
  const folder = freshFolder("phone-away-full");
  const settings = { language: "en", appearance: "light", phones: { on: true } } as const;
  const app = await startApp(folder, settings, AWAY);
  const happened = () => heldIn(folder, HAPPENED)?.trim().split("\n") ?? [];
  try {
    const { page } = app;
    await openSettings(page, "phones");
    await says(page, FULL);
    await firstClose(page, messagesOf("en"), folder, 0);
    await iconShown(folder);
    pressIcon(folder, "open");
    await iconGone(folder);
    await says(page, LEFT);
    // The next close, from no full screen, is the first to hide the window.
    await closeWindow(page);
    await iconShown(folder);
    assert.deepEqual(happened().slice(1), ["leaves the full screen", "hidden"]);
  } finally {
    await app.close();
  }
});

void test(
  "with Phone access off, Settings says that Tailscale is on once the person comes back",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("phone-away-tailscale");
    const app = await startApp(folder, { language: "en", appearance: "light" }, AWAY);
    try {
      const { page } = app;
      await openSettings(page, "phones");
      await shown(page.getByText(say("settings.phones.tailscaleOff")));
      await says(page, TAILSCALE);
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await shown(page.getByText(say("settings.phones.tailscaleOn")));
      await shown(page.getByText(say("settings.phones.awayOn")));
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
