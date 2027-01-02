// The guide to Tailscale in Settings' Phones, as the end-to-end tests go through it. Made-up data
// only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdirSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { count } from "../../src/renderer/format.ts";
import { GUIDE_STEPS, type GuideStep } from "../../src/renderer/settings/phones/tailscale-steps.ts";
import type { ScriptedPhone } from "../scripted-phone.ts";
import { shown, STEP_MS } from "./app.ts";
import { AWAY } from "./close-steps.ts";
import { TAILSCALE_HERE } from "./close-words.ts";
import { messagesOf, type Say } from "./messages.ts";
import { allowed, asks, codeShown, press } from "./phone-steps.ts";

export const ON_TAILSCALE = {
  ...AWAY,
  APPLYCALM_PHONE_ADDRESSES: `127.0.0.1 ${TAILSCALE_HERE}`,
} as const;
export const NAMES = { en: "هاتف رنا", ar: "Rana's phone" } as const;
export const SECOND = { en: "Rana's tablet", ar: "لوح رنا" } as const;

export type Language = keyof typeof NAMES;

export const stepOf = (page: Page, step: GuideStep) => page.locator(`[data-step=${step}]`);
export const openSteps = (page: Page, say: Say) => press(page, say("settings.phones.guide.open"));

/** Waits until the person is at `step`, with exactly `done` steps ticked. */
export async function isAt(
  page: Page,
  language: Language,
  step: GuideStep,
  done: number,
): Promise<void> {
  const say = messagesOf(language);
  const [some, all] = [count(done, language), count(GUIDE_STEPS.length, language)];
  await shown(page.locator(`[data-step=${step}][aria-current=step]`), { timeout: STEP_MS });
  const words = say("settings.phones.guide.progress", { done: some, all });
  await shown(page.getByText(words, { exact: true }));
  assert.equal(await page.locator("[data-step][data-done]").count(), done);
  assert.equal(await page.locator("[data-step][aria-current]").count(), 1);
}

/** What the phone app says once its safe has the address. */
export const keeps = (phone: ScriptedPhone, port: number) =>
  phone.send({
    type: "call",
    id: 1,
    name: "confirmPlace",
    input: { hosts: ["127.0.0.1", TAILSCALE_HERE], port },
  });

/** Adds a phone called `name`, which then is here and has heard the address at `port`. */
export async function addsNamed(page: Page, say: Say, folder: string, name: string) {
  const invite = await codeShown(page, say, folder);
  const phone = await asks(page, say, invite, name);
  await press(page, say("settings.phones.allow"));
  await allowed(phone);
  return { phone, invite, port: invite.port };
}

/** Runs `body` while the app on `folder` can save no setting, and no other port with it. */
export async function withNoSave(folder: string, body: () => Promise<void>): Promise<void> {
  // A folder where the settings are written first.
  const inTheWay = join(folder, "settings.json.next");
  mkdirSync(inTheWay);
  await body();
  rmdirSync(inTheWay);
}
