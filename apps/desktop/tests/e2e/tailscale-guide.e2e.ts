// The guide to Tailscale in Settings' Phones (ARCHITECTURE §8), as a person goes through it who has
// nothing yet: no Phone access, no phone and no Tailscale. Each step ticks itself once the app sees
// it. The network is the tests' own (close-main.ts). Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts tailscale-guide
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { TAILSCALE_PAGES } from "@applycalm/core/phone-link/tailscale-pages";
import type { Invite } from "@applycalm/core/phone-link/invite";
import { count } from "../../src/renderer/format.ts";
import { qrSquares } from "../../src/renderer/settings/phones/qr-squares.ts";
import type { GuideStep } from "../../src/renderer/settings/phones/tailscale-steps.ts";
import { scriptedPhone, type ScriptedPhone } from "../scripted-phone.ts";
import { OVER_TAILSCALE } from "../tailscale-here.ts";
import {
  freshFolder,
  LIMIT,
  openSettings,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { heldIn } from "./box-file.ts";
import { AWAY, says } from "./close-steps.ts";
import { TAILSCALE } from "./close-words.ts";
import { messagesOf, type Say } from "./messages.ts";
import { allowed, asks, codeInPanel, press, serverOfTest, squaresDrawn } from "./phone-steps.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/tailscale-guide");
mkdirSync(shots, { recursive: true });
const HOME = "127.0.0.1";
const NAMES = { en: "هاتف رنا", ar: "Rana's phone" } as const;

const guideOf = (page: Page, say: Say) =>
  page.getByRole("dialog", { name: say("settings.phones.guide.open"), exact: true });
const stepOf = (page: Page, step: GuideStep) => page.locator(`[data-step=${step}]`);

/** Waits until exactly `done` of the five steps have their tick. */
async function ticked(page: Page, language: "en" | "ar", done: number): Promise<void> {
  const [some, all] = [count(done, language), count(5, language)];
  const words = messagesOf(language)("settings.phones.guide.progress", { done: some, all });
  await shown(page.getByText(words, { exact: true }), { timeout: STEP_MS });
  assert.equal(await page.locator("[data-step][data-done]").count(), done);
}

/** The phone calls at `host` and is let in. */
async function comesTo(host: string, invite: Invite, own: ScriptedPhone["own"]) {
  const phone = scriptedPhone({ ...invite, hosts: [host] }, own);
  assert.deepEqual(await phone.next(), { type: "opened" });
  await allowed(phone);
  return phone;
}

/** The download page, which opens in the person's own browser, or as an address where none does. */
async function opensPage(page: Page, say: Say, folder: string): Promise<void> {
  const noBrowser = join(folder, "no-browser");
  writeFileSync(noBrowser, "");
  await press(page, say("settings.phones.guide.computer.page"));
  const address = stepOf(page, "computer").getByText(TAILSCALE_PAGES.computer, { exact: true });
  await shown(address);
  rmSync(noBrowser);
  await press(page, say("settings.phones.guide.computer.page"));
  await shown(address, { state: "detached" });
  assert.equal(heldIn(folder, "opened-links"), `${TAILSCALE_PAGES.computer}\n`);
}

/** Turns Phone access on and adds a phone, both from the step that needs them. */
async function addsPhone(page: Page, say: Say, folder: string, name: string) {
  await press(page, say("settings.phones.guide.home.turnOn"));
  await press(page, say("settings.phones.guide.home.add"));
  const invite = await codeInPanel(page, say, folder);
  const phone = await asks(page, say, invite, name);
  await press(page, say("settings.phones.allow"));
  await allowed(phone);
  return { phone, invite };
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language} ${appearance}, the guide ticks each step as this computer and then the phone are on Tailscale`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const name = NAMES[language];
      const folder = freshFolder(`tailscale-guide-${language}`);
      const app = await startApp(folder, { language, appearance }, AWAY);
      const { page } = app;
      const picture = (state: string) =>
        page.screenshot({ path: join(shots, `${state}-${language}-${appearance}.png`) });
      try {
        await setPageSize(page, { width: 1280, height: 1000 });
        await openSettings(page, "phones");
        await shown(page.getByText(say("settings.phones.tailscaleOff")));
        await picture("row-off");
        await press(page, say("settings.phones.guide.open"));
        await ticked(page, language, 0);
        await picture("nothing-on");
        // This build knows no server, so the guide speaks of none.
        assert.equal(await page.getByText(say("settings.phones.guide.serverOff")).count(), 0);
        await opensPage(page, say, folder);
        assert.deepEqual(await squaresDrawn(page), qrSquares(TAILSCALE_PAGES.iPhone));
        await page.getByRole("radio", { name: "Android", exact: true }).click();
        assert.deepEqual(await squaresDrawn(page), qrSquares(TAILSCALE_PAGES.android));

        const { phone, invite } = await addsPhone(page, say, folder, name);
        await shown(guideOf(page, say));
        await shown(
          stepOf(page, "home").getByText(say("settings.phones.guide.home.unknown"), {
            exact: true,
          }),
        );
        phone.leave();

        await says(page, TAILSCALE);
        await ticked(page, language, 2);
        const home = stepOf(page, "home").getByRole("listitem");
        await shown(home.filter({ hasText: say("settings.phones.guide.home.notYet") }));
        await picture("computer-on");

        // The listener takes the new address within ten seconds, and the phone then hears it.
        const near = await comesTo(HOME, invite, phone.own);
        await ticked(page, language, 3);
        await shown(home.filter({ hasText: say("settings.phones.guide.home.has") }));
        await picture("phone-has-address");
        near.leave();

        await comesTo(OVER_TAILSCALE, invite, phone.own);
        await shown(page.getByText(say("settings.phones.guide.allDone"), { exact: true }));
        assert.equal(await page.locator("[data-step][data-done]").count(), 5);
        await picture("phone-on");
        await press(page, say("settings.phones.close"));
        const opener = page.getByRole("button", { name: say("settings.phones.guide.open") });
        await shown(opener.and(page.locator(":focus")));
        await shown(page.getByText(say("settings.phones.overCame"), { exact: true }));
        await picture("row-on");
      } finally {
        await app.close();
      }
    },
  );

for (const [language, appearance] of [
  ["en", "dark"],
  ["ar", "light"],
] as const)
  void test(
    `in ${language} ${appearance}, a build with the server says first that one switch does without Tailscale`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const folder = freshFolder(`tailscale-guide-server-${language}`);
      const place = await serverOfTest();
      const settings = { language, appearance, phones: { on: true } } as const;
      const app = await startApp(folder, settings, { ...AWAY, APPLYCALM_SERVER: place.address });
      const { page } = app;
      try {
        // The smallest window, where the steps scroll between the title and Close.
        await setPageSize(page, { width: 960, height: 640 });
        await openSettings(page, "phones");
        await press(page, say("settings.phones.guide.open"));
        await shown(page.getByText(say("settings.phones.guide.serverOff"), { exact: true }));
        await shown(page.getByRole("button", { name: say("settings.phones.close"), exact: true }));
        await page.screenshot({ path: join(shots, `server-${language}-${appearance}.png`) });
        await press(page, say("settings.phones.guide.serverTurnOn"));
        await shown(page.getByText(say("settings.phones.guide.serverOn"), { exact: true }));
        await page.keyboard.press("Escape");
        await shown(guideOf(page, say), { state: "detached" });
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
