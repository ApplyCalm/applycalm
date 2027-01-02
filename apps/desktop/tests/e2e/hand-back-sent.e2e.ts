// The form server and the harness use made-up data. Only the person's press sends the form.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { HandBackChoice } from "@applycalm/core/phone-link/live-tab";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import {
  approveCv,
  browserBar,
  findTab,
  handoff,
  read,
  SUMMARY,
  tabPage,
  toFill,
  turnsIn,
  untilEnded,
} from "./fill-steps.ts";
import { appWith, fitCard, importCvs } from "./fit-steps.ts";
import { endings, send, shownId, siteCard } from "./job-steps.ts";
import { startsAgain, toForm } from "./gone-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const form = `${forms.pageUrl("person-sends")}#script=/sent/broken`;
const posts = () =>
  forms.requests.filter((r) => r.method === "POST" && r.path === "/sent/broken").length;
const shots = join(import.meta.dirname, "../../dist/e2e/hand-back-sent");
mkdirSync(shots, { recursive: true });
const next = "I filled the rest. Check it before you submit.";
const pause = { calls: [read, handoff("button_needs_human", "Check the last step.")] };
const finish = { calls: [read, handoff("ready_to_submit", next)] };
const status = (page: Page) =>
  page.evaluate(async () => (await window.applycalm.listApplications())[0]?.status);

async function asks(page: Page, say: Say) {
  const back = browserBar(page).getByRole("button", { name: say("browser.handBack") });
  await shown(back);
  await back.click();
  const dialog = page.getByRole("dialog", { name: say("browser.didItArrive") });
  await shown(dialog, { timeout: STEP_MS });
  const cancel = dialog.getByRole("button", { name: say("commands.cancel") });
  await shown(cancel);
  assert.ok(await cancel.evaluate((button) => document.activeElement === button));
  return { back, dialog, cancel };
}

for (const language of ["en", "ar"] as const)
  for (const look of ["light", "dark"] as const)
    void test(`Hand back after an uncertain send in ${language}, ${look}`, LIMIT, async () => {
      const label = `${language}-${look}`;
      const turns = turnsIn(language, form, [pause, finish]);
      const app = await appWith(`sent-back-${label}`, language, turns, look);
      const { page } = app;
      const say = messagesOf(language);
      const before = posts();
      try {
        await toFill(page, say, form, "handoff");
        await untilEnded(page, "ended");
        const tab = tabPage(app, form);
        await tab.getByRole("button", { name: "Submit application" }).click();
        await shown(page.locator('[data-part="sent-form"]').last(), { timeout: STEP_MS });
        const runs = await endings(page);
        await page.screenshot({ path: join(shots, `${label}-before.png`) });
        const { back, dialog, cancel } = await asks(page, say);
        await page.screenshot({ path: join(shots, `${label}-after.png`) });
        if (language === "en") await cancel.click();
        else await cancel.press("Escape");
        await shown(dialog, { state: "hidden" });
        await shown(back);
        assert.equal(await status(page), "needsYou");
        assert.deepEqual(await endings(page), runs);
        assert.ok(await back.evaluate((button) => document.activeElement === button));
        const again = await asks(page, say);
        if (look === "light") {
          await again.dialog.getByRole("button", { name: say("browser.continueFilling") }).click();
          await shown(page.getByText(next), { timeout: STEP_MS });
          await untilEnded(page, "ended", runs.length + 1);
          assert.equal((await endings(page)).length, runs.length + 1);
        } else {
          await again.dialog.getByRole("button", { name: say("browser.itArrived") }).click();
          await until("Applied", async () =>
            (await status(page)) === "applied" ? true : undefined,
          );
          assert.deepEqual(await endings(page), runs);
        }
        assert.equal(posts(), before + 1);
      } finally {
        await app.close();
      }
    });

const say = messagesOf("en");

async function sent(name: string, address = form) {
  const app = await appWith(name, "en", turnsIn("en", address, [pause, finish]));
  const { page } = app;
  try {
    await toFill(page, say, address, "handoff");
    await untilEnded(page, "ended");
    const tab = tabPage(app, address);
    await tab.getByRole("button", { name: "Submit application" }).click();
    if (address === form)
      await shown(page.locator('[data-part="sent-form"]').last(), { timeout: STEP_MS });
    return { app, page, tab, id: shownId(page), before: await endings(page) };
  } catch (error) {
    await app.close();
    throw error;
  }
}

const answer = (page: Page, application: string, choice: HandBackChoice) =>
  page.evaluate((input) => window.applycalm.handBack(input), { application, choice });

const questionFor = async (page: Page, id: string) => {
  const reply = await page.evaluate((application) => window.applycalm.handBack(application), id);
  assert.ok(reply && typeof reply === "object", "Hand back must ask first");
  return reply.question;
};

void test(
  "a form still on its way asks before a fill, before the feed has an answer",
  LIMIT,
  async () => {
    const waiting = forms.pageUrl("person-sends") + "#script=/silent";
    const { app, page, id, before, tab } = await sent("hand-back-on-its-way", waiting);
    try {
      await shown(tab.getByText("Sending your application"), { timeout: STEP_MS });
      assert.equal(await page.locator('[data-part="sent-form"]').count(), 0);
      const question = await questionFor(page, id);
      await answer(page, id, { question, answer: "cancel" });
      assert.deepEqual(await endings(page), before);
      assert.equal(await status(page), "needsYou");
    } finally {
      await app.close();
    }
  },
);

void test("a quit while a form is on its way keeps that it may have been sent", LIMIT, async () => {
  const waiting = `${forms.pageUrl("person-sends")}#script=/silent`;
  const { app, page, id, tab } = await sent("hand-back-quit", waiting);
  try {
    await shown(tab.getByText("Sending your application"), { timeout: STEP_MS });
    assert.equal(await page.locator('[data-part="sent-form"]').count(), 0);
  } finally {
    await app.close();
  }
  const again = await startApp(app.userData, { language: "en", appearance: "light" });
  try {
    await again.page.goto(`applycalm://app/index.html#workspace/${id}`);
    await shown(again.page.locator('[data-part="sent-form"]').last(), { timeout: STEP_MS });
    await questionFor(again.page, id);
  } finally {
    await again.close();
  }
});

void test(
  "a site answered but the page has yet to say whether the form arrived",
  LIMIT,
  async () => {
    const waiting = forms.pageUrl("person-sends") + "#loads=/sent/error";
    const { app, page, id, before, tab } = await sent("hand-back-after-answer", waiting);
    try {
      await shown(tab.getByText("Please correct the errors below."), { timeout: STEP_MS });
      assert.equal(await page.locator('[data-part="sent-form"]').count(), 0);
      const question = await questionFor(page, id);
      await shown(page.locator('[data-part="sent-form"]').last(), { timeout: STEP_MS });
      assert.equal(await answer(page, id, { question, answer: "fill" }), "changed");
      assert.deepEqual(await endings(page), before);
      assert.equal(await status(page), "needsYou");
    } finally {
      await app.close();
    }
  },
);

void test(
  "a send in the tab opened from the site card asks before another fill",
  LIMIT,
  async () => {
    const address = forms.pageUrl("person-sends") + "#script=/silent";
    const app = await appWith("hand-back-card-tab", "en", turnsIn("en", address, [pause, finish]));
    const { page } = app;
    try {
      await importCvs(page);
      await send(page, say, forms.pageUrl("employer"));
      const card = await siteCard(page, say, address);
      await card.getByRole("button", { name: say("site.open"), exact: true }).click();
      const tabs = page.getByRole("list", { name: say("browser.tabs") }).getByRole("listitem");
      await shown(tabs.nth(1).getByText("Field engineer"), { timeout: STEP_MS });
      const opened = tabPage(app, address);
      const name = opened.getByRole("textbox", { name: "Full name" });
      await name.click();
      await name.pressSequentially("Rana Example");
      await card.getByRole("button", { name: say("site.confirm") }).click();
      const fit = await fitCard(page, say);
      await fit.getByRole("button", { name: say("fit.tailor") }).click();
      await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
      await approveCv(page, say, "handoff");
      await untilEnded(page, "ended");
      const id = shownId(page);
      const before = await endings(page);
      await tabs.nth(1).getByRole("button").first().click();
      await shown(tabs.nth(1).locator("[aria-current]"), { timeout: STEP_MS });
      await opened.getByRole("button", { name: "Submit application" }).click();
      await shown(opened.getByText("Sending your application"), { timeout: STEP_MS });
      assert.equal(await page.locator('[data-part="sent-form"]').count(), 0);
      const question = await questionFor(page, id);
      await answer(page, id, { question, answer: "cancel" });
      assert.deepEqual(await endings(page), before);
      assert.equal(await status(page), "needsYou");
    } finally {
      await app.close();
    }
  },
);

void test("a replacement in a popup cannot inherit Continue filling", LIMIT, async () => {
  const address = forms.pageUrl("person-sends") + "?popup=1#script=/sent/broken";
  const app = await appWith("hand-back-popup", "en", turnsIn("en", form, [pause, finish]));
  const { page } = app;
  try {
    await toFill(page, say, form, "handoff");
    await untilEnded(page, "ended");
    const id = shownId(page);
    const tab = tabPage(app, form);
    await tab.evaluate((href) => {
      const link = document.createElement("a");
      link.href = href;
      link.target = "_blank";
      link.textContent = "Open application";
      document.body.prepend(link);
    }, address);
    await tab.getByRole("link", { name: "Open application" }).click();
    const popup = await until("the form in a popup", () => findTab(app, address));
    const before = await endings(page);
    await popup.getByRole("button", { name: "Submit application" }).click();
    await shown(page.locator('[data-part="sent-form"]').last(), { timeout: STEP_MS });
    const question = await questionFor(page, id);
    await popup.reload();
    assert.equal(await answer(page, id, { question, answer: "fill" }), "changed");
    assert.deepEqual(await endings(page), before);
    assert.equal(await status(page), "needsYou");
  } finally {
    await app.close();
  }
});

void test("a new document at the same address cannot inherit It arrived", LIMIT, async () => {
  const { app, page, id, before, tab } = await sent("hand-back-same-address");
  try {
    const question = await questionFor(page, id);
    await tab.reload();
    const reply = await answer(page, id, { question, answer: "applied" });
    assert.equal(reply, "changed");
    assert.deepEqual(await endings(page), before);
    assert.equal(await status(page), "needsYou");
  } finally {
    await app.close();
  }
});

void test("a replacement inside an embedded form cannot inherit the answer", LIMIT, async () => {
  const address = forms.pageUrl("person-sends") + "#frame-tells";
  const app = await appWith("hand-back-new-frame", "en", turnsIn("en", address, [pause, finish]));
  const { page } = app;
  try {
    await toFill(page, say, address, "handoff");
    await untilEnded(page, "ended");
    const id = shownId(page);
    const tab = tabPage(app, address);
    const frame = tab.frame({ url: /#script=\/sent\/json$/ });
    assert.ok(frame);
    const before = posts();
    await frame.goto(forms.pageUrl("person-sends") + "?step=1#script=/sent/broken");
    await frame.getByRole("button", { name: "Submit application" }).click();
    await shown(page.locator('[data-part="sent-form"]').last(), { timeout: STEP_MS });
    assert.equal(posts(), before + 1);
    const question = await questionFor(page, id);
    await frame.goto(forms.pageUrl("person-sends") + "?step=2#loads");
    assert.equal(await answer(page, id, { question, answer: "applied" }), "changed");
    assert.equal(await status(page), "needsYou");
  } finally {
    await app.close();
  }
});

const reopened = { calls: [toForm, ...finish.calls] };

void test("Continue filling can open a tab after a restart", LIMIT, async () => {
  const { app, id, before } = await sent("hand-back-no-tab");
  await app.close();
  const again = await startsAgain(app.userData, ["en", "light"], id, [reopened]);
  try {
    const { dialog } = await asks(again.page, say);
    await dialog.getByRole("button", { name: say("browser.continueFilling") }).click();
    await untilEnded(again.page, "ended", before.length + 1);
    await shown(again.page.getByText(next), { timeout: STEP_MS });
  } finally {
    await again.close();
  }
});

void test("Fill the form again still works for a later unsent ready form", LIMIT, async () => {
  const { app, id, before, page } = await sent("hand-back-ready-again");
  try {
    const question = await questionFor(page, id);
    await answer(page, id, { question, answer: "fill" });
    await untilEnded(page, "ended", before.length + 1);
    assert.equal(await status(page), "ready");
  } finally {
    await app.close();
  }
  const again = await startsAgain(app.userData, ["en", "light"], id, [reopened]);
  try {
    const fill = again.page
      .getByRole("button", { name: say("ready.fillAgain"), exact: true })
      .first();
    await shown(fill, { timeout: STEP_MS });
    await fill.click();
    await untilEnded(again.page, "ended", before.length + 2);
    assert.equal(await status(again.page), "ready");
  } finally {
    await again.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
