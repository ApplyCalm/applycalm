// Steps on Settings' Phones for the end-to-end tests, with a scripted phone. Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { type Invite, readInvite } from "@applycalm/core/phone-link/invite";
import { type MeetingPlace, meetingPlace } from "../meeting-place.ts";
import { hearsPast, scriptedPhone, type ScriptedPhone } from "../scripted-phone.ts";
import { qrSquares } from "../../src/renderer/settings/phones/qr-squares.ts";
import { openSettings, shown } from "./app.ts";
import { atTestEnd } from "./at-test-end.ts";
import type { Say } from "./messages.ts";
import { until } from "./until.ts";

/** The app's own address, which phones reach it at. */
export const HERE = { APPLYCALM_PHONE_ADDRESSES: "127.0.0.1" } as const;

/** The stand-in of ApplyCalm's own server, which closes with the test also when no app starts. */
export async function serverOfTest(): Promise<MeetingPlace> {
  const place = await meetingPlace();
  atTestEnd(place.close);
  return place;
}

/** Another program's hold on a port of this computer's IPv6 address, until `frees`. */
export async function portTaken() {
  const other = createServer().unref();
  other.listen(0, "::1");
  await once(other, "listening");
  const at = other.address();
  assert.ok(typeof at === "object" && at !== null);
  return { port: at.port, frees: () => other.close() };
}

export const press = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).click();

/** Waits until the page's thanks moved the one application to Applied, with no word of the person. */
export async function untilApplied(page: Page): Promise<void> {
  await until("application under Applied", async () => {
    const [only] = await page.evaluate(() => window.applycalm.listApplications());
    return only?.status === "applied" || undefined;
  });
  await shown(page.locator("[data-part=feed]"));
}

/** The text Copy code gives in a hidden run, which writes it to a file of the app's `folder`. */
export async function codeCopied(page: Page, say: Say, folder: string): Promise<string> {
  const copied = join(folder, "copied");
  rmSync(copied, { force: true });
  await press(page, say("settings.phones.copyCode"));
  await shown(page.getByRole("button", { name: say("pack.copied"), exact: true }));
  return readFileSync(copied, "utf8");
}

/** Shows a code, and reads it as the phone does. */
export async function codeShown(page: Page, say: Say, folder: string): Promise<Invite> {
  await press(page, say("settings.phones.showCode"));
  return codeInPanel(page, say, folder);
}

/**
 * The code's picture as a camera sees it, true for a dark square. It is drawn dark on light in
 * dark mode too, so a square in between fits neither and fails here.
 */
export const squaresDrawn = (page: Page) =>
  page.locator("canvas[data-part=phone-qr]").evaluate((canvas: HTMLCanvasElement) => {
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("The picture has no canvas");
    const square = 8;
    return Array.from({ length: canvas.height / square }, (_row, y) =>
      Array.from({ length: canvas.width / square }, (_square, x) => {
        const middle = [(x + 0.5) * square, (y + 0.5) * square, 1, 1] as const;
        const light = context.getImageData(...middle).data.slice(0, 3);
        if (light.every((part) => part > 240)) return false;
        if (light.every((part) => part < 50)) return true;
        throw new Error(`The square ${x}, ${y} is neither dark nor light`);
      }),
    );
  });

export async function codeInPanel(page: Page, say: Say, folder: string): Promise<Invite> {
  const panel = page.getByRole("dialog", { name: say("settings.phones.add"), exact: true });
  await shown(panel);
  await shown(panel.getByRole("img", { name: say("settings.phones.codePicture"), exact: true }));
  const text = await codeCopied(page, say, folder);
  assert.deepEqual(await squaresDrawn(page), qrSquares(text));
  // The picture and Copy code are enough, so the text itself stays out of the way.
  assert.equal(await panel.locator("[data-part=phone-code]").count(), 0);
  const invite = readInvite(text);
  assert.ok(invite !== undefined);
  return invite;
}

/** A phone gives its name with the code, and the panel asks about it. */
export async function asks(
  page: Page,
  say: Say,
  invite: Invite,
  name: string,
): Promise<ScriptedPhone> {
  const phone = scriptedPhone(invite);
  assert.deepEqual(await phone.next(), { type: "opened" });
  await phone.ask(name);
  const waiting = await phone.next();
  assert.ok(waiting.type === "pair" && waiting.state === "waiting");
  const question = page.getByRole("dialog", { name: say("settings.phones.ask"), exact: true });
  await shown(question.getByText(name, { exact: true }));
  const digits = await question.locator("[data-part=phone-digits]").textContent();
  assert.equal(digits, waiting.digits);
  return phone;
}

/** The phone hears that it is allowed, and then that nothing waits on the person. */
export async function allowed(phone: ScriptedPhone): Promise<void> {
  const heard = await hearsPast("digits", phone);
  assert.ok(heard.type === "pair" && heard.state === "allowed");
  assert.deepEqual(await phone.next(), { type: "needsYou", waiting: [] });
}

export const phoneRow = (page: Page, name: string) =>
  page.locator("[data-section=phones]").getByRole("group", { name, exact: true });

export const accessChoice = (page: Page, say: Say, choice: "on" | "off") =>
  page
    .getByRole("radiogroup", { name: say("settings.phones.access") })
    .getByRole("radio", { name: say(`settings.phones.${choice}`), exact: true });

/** The switch for the way through ApplyCalm's own server. */
export const awayChoice = (page: Page, say: Say, choice: "on" | "off") =>
  page
    .getByRole("radiogroup", { name: say("settings.phones.away") })
    .getByRole("radio", { name: say(`settings.phones.${choice}`), exact: true });

export async function removePhone(page: Page, say: Say, name: string): Promise<void> {
  await phoneRow(page, name).getByRole("button").click();
  await shown(page.getByRole("alertdialog").getByText(say("settings.phones.removeChanges")));
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: say("settings.phones.remove"), exact: true })
    .click();
}

/** Turns Phone access on, shows a code and allows the phone that reads it. */
export async function pairOne(page: Page, say: Say, folder: string, name: string) {
  await openSettings(page, "phones");
  await accessChoice(page, say, "on").click();
  await shown(page.getByText(say("settings.phones.none")));
  const invite = await codeShown(page, say, folder);
  const phone = await asks(page, say, invite, name);
  await press(page, say("settings.phones.allow"));
  await allowed(phone);
  await shown(phoneRow(page, name).getByText(say("settings.phones.here")));
  return { phone, invite };
}
