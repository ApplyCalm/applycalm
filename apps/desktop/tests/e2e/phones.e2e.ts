// Settings' Phones with a scripted phone, on this computer's own address (ARCHITECTURE §8): the
// person turns Phone access on, shows a code, allows a phone by its six digits, refuses another
// one and removes the first. A used code, an old one, a wrong key and a removed phone get nothing.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phones
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdirSync, rmdirSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { type Invite, readInvite } from "@applycalm/core/phone-link/invite";
import { nodeCrypto } from "@applycalm/core/phone-link/node-crypto";
import { scriptedPhone, type ScriptedPhone } from "../scripted-phone.ts";
import { qrSquares } from "../../src/renderer/settings/phones/qr-squares.ts";
import {
  freshFolder,
  LIMIT,
  openSettings,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const HERE = { APPLYCALM_PHONE_ADDRESSES: "127.0.0.1" } as const;
/** Each phone's name is in the other language than the page, so its direction is its own. */
const NAMES = { en: "هاتف رنا", ar: "Rana's phone (2)" } as const;

const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();

/** The code on show, read from the panel's text as the phone gets it. */
async function codeShown(page: Page, say: Say): Promise<Invite> {
  await press(page, say("settings.phones.showCode"));
  return codeInPanel(page, say);
}

/**
 * The code's picture as a camera sees it, true for a dark square. It is drawn dark on light in
 * dark mode too, so a square in between fits neither and fails here.
 */
const squaresDrawn = (page: Page) =>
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

async function codeInPanel(page: Page, say: Say): Promise<Invite> {
  const panel = page.getByRole("dialog", { name: say("settings.phones.add"), exact: true });
  await shown(panel);
  const text = await panel.locator("[data-part=phone-code]").innerText();
  await shown(panel.getByRole("img", { name: say("settings.phones.codePicture"), exact: true }));
  assert.deepEqual(await squaresDrawn(page), qrSquares(text));
  const invite = readInvite(text);
  assert.ok(invite !== undefined);
  return invite;
}

/** A phone gives its name with the code, and the panel asks about it. */
async function asks(page: Page, say: Say, invite: Invite, name: string): Promise<ScriptedPhone> {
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

async function refused(phone: ScriptedPhone): Promise<void> {
  assert.deepEqual(await phone.next(), { type: "pair", state: "refused" });
  assert.deepEqual(await phone.next(), { type: "closed" });
}

async function codeRefused(invite: Invite): Promise<void> {
  const phone = scriptedPhone(invite);
  assert.deepEqual(await phone.next(), { type: "opened" });
  await phone.ask("Another phone");
  await refused(phone);
}

async function allowed(phone: ScriptedPhone): Promise<void> {
  const heard = await phone.next();
  assert.ok(heard.type === "pair" && heard.state === "allowed");
}

const phoneRow = (page: Page, name: string) =>
  page.locator("[data-section=phones]").getByRole("group", { name, exact: true });

const accessChoice = (page: Page, say: Say, choice: "on" | "off") =>
  page
    .getByRole("radiogroup", { name: say("settings.phones.access") })
    .getByRole("radio", { name: say(`settings.phones.${choice}`), exact: true });

/** Turns Phone access on and allows a phone, whose code is good for no other one. */
async function pairFirst(page: Page, say: Say, name: string) {
  await openSettings(page, "phones");
  await accessChoice(page, say, "on").click();
  await shown(page.getByText(say("settings.phones.none")));
  const invite = await codeShown(page, say);
  const phone = await asks(page, say, invite, name);
  await press(page, say("settings.phones.allow"));
  await allowed(phone);
  await shown(phoneRow(page, name).getByText(say("settings.phones.here")));
  await codeRefused(invite);
  return { phone, invite };
}

/** An old code, a wrong key and a phone the person refuses, none of which gets in. */
async function othersStayOut(page: Page, say: Say): Promise<void> {
  const old = await codeShown(page, say);
  const wrong = scriptedPhone({ ...old, key: nodeCrypto.newKeyPair().publicKey });
  assert.deepEqual(await wrong.next(), { type: "closed" });
  await press(page, say("settings.phones.close"));
  await codeRefused(old);
  const other = await asks(page, say, await codeShown(page, say), "Another phone");
  await press(page, say("settings.phones.refuse"));
  await refused(other);
  // One that leaves before the answer says so, and New code goes on from there.
  const hasty = await asks(page, say, await codeShown(page, say), "Hasty phone");
  hasty.leave();
  const left = page.getByRole("dialog", { name: say("settings.phones.gone"), exact: true });
  await shown(left);
  await press(page, say("settings.phones.newCode"));
  const unseen = await asks(page, say, await codeInPanel(page, say), "Unseen phone");
  // The person goes to another section, and nobody looks at the question any more.
  await page.evaluate(() => {
    location.hash = "settings/general";
  });
  await refused(unseen);
  await openSettings(page, "phones");
}

async function removePhone(page: Page, say: Say, name: string): Promise<void> {
  await phoneRow(page, name).getByRole("button").click();
  await shown(page.getByRole("alertdialog").getByText(say("settings.phones.removeChanges")));
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: say("settings.phones.remove"), exact: true })
    .click();
}

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a phone pairs once the person allows it, is known after a restart, and is cut off by Remove`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const name = NAMES[language];
      const folder = freshFolder(`phones-${language}`);
      const first = await startApp(folder, { language, appearance: "light" }, HERE);
      let paired: Awaited<ReturnType<typeof pairFirst>>;
      try {
        paired = await pairFirst(first.page, say, name);
        await othersStayOut(first.page, say);
      } finally {
        await first.close();
      }
      assert.deepEqual(await paired.phone.next(), { type: "closed" });
      const app = await startApp(folder, undefined, HERE);
      try {
        // Nobody opened Settings yet, and the phone finds the computer where it was.
        const phone = scriptedPhone(paired.invite, paired.phone.own);
        assert.deepEqual(await phone.next(), { type: "opened" });
        await allowed(phone);
        await openSettings(app.page, "phones");
        await shown(phoneRow(app.page, name).getByText(say("settings.phones.here")));
        await removePhone(app.page, say, name);
        await refused(phone);
        await shown(app.page.getByText(say("settings.phones.none")));
        const again = scriptedPhone(paired.invite, paired.phone.own);
        assert.deepEqual(await again.next(), { type: "opened" });
        await refused(again);
      } finally {
        await app.close();
      }
    },
  );

void test("with no network of its own the app says so and shows no code", LIMIT, async () => {
  const say = messagesOf("en");
  const app = await startApp(freshFolder("phones-no-network"), {
    language: "en",
    appearance: "light",
    phones: { on: true },
  });
  try {
    await openSettings(app.page, "phones");
    await shown(app.page.getByText(say("settings.phones.noAddress")));
    const show = app.page.getByRole("button", { name: say("settings.phones.showCode") });
    assert.equal(await show.count(), 0);
  } finally {
    await app.close();
  }
});

void test(
  "an Off that cannot be saved is not shown as Off, and one that can is",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("phones-off");
    const settings = { language: "en", appearance: "light", phones: { on: true } } as const;
    const app = await startApp(folder, settings, HERE);
    try {
      await openSettings(app.page, "phones");
      const [on, off] = [accessChoice(app.page, say, "on"), accessChoice(app.page, say, "off")];
      await shown(app.page.getByRole("button", { name: say("settings.phones.showCode") }));
      // A folder where the settings are written first.
      const inTheWay = join(folder, "settings.json.next");
      mkdirSync(inTheWay);
      await off.click();
      await shown(app.page.getByText(say("settings.phones.offNotSaved")));
      assert.deepEqual([await on.isChecked(), await off.isChecked()], [true, false]);
      rmdirSync(inTheWay);
      await off.click();
      await shown(app.page.getByText(say("settings.phones.offNotSaved")), { state: "detached" });
      assert.equal(await off.isChecked(), true);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a port taken on one network is said, and another port opens on both",
  LIMIT,
  async () => {
    const say = messagesOf("ar");
    const other = createServer().unref();
    other.listen(0, "::1");
    await once(other, "listening");
    const at = other.address();
    assert.ok(typeof at === "object" && at !== null);
    const app = await startApp(
      freshFolder("phones-partly"),
      { language: "ar", appearance: "dark", phones: { on: true, port: at.port } },
      { APPLYCALM_PHONE_ADDRESSES: "127.0.0.1 ::1" },
    );
    try {
      await openSettings(app.page, "phones");
      const says = app.page.getByText(
        say("settings.phones.portTakenPartly", { port: String(at.port) }),
      );
      await shown(says);
      assert.deepEqual((await codeShown(app.page, say)).hosts, ["127.0.0.1"]);
      await press(app.page, say("settings.phones.close"));
      await press(app.page, say("settings.phones.otherPort"));
      await shown(says, { state: "detached" });
      const invite = await codeShown(app.page, say);
      assert.deepEqual([invite.hosts, invite.port === at.port], [["127.0.0.1", "::1"], false]);
    } finally {
      await app.close();
      other.close();
    }
  },
);

void test(
  "with larger text in the smallest window, a copy that failed says so in view",
  LIMIT,
  async () => {
    const say = messagesOf("ar");
    const app = await startApp(
      freshFolder("phones-small"),
      { language: "ar", appearance: "dark", textSize: "larger", phones: { on: true } },
      HERE,
    );
    try {
      await setPageSize(app.page, { width: 960, height: 640 });
      await openSettings(app.page, "phones");
      await codeShown(app.page, say);
      const panel = app.page.getByRole("dialog", { name: say("settings.phones.add"), exact: true });
      await app.page.evaluate(() => {
        navigator.clipboard.writeText = () => Promise.reject(new Error("The system said no"));
      });
      await press(app.page, say("settings.phones.copyCode"));
      const failed = await panel.getByRole("alert").boundingBox();
      const close = await panel
        .getByRole("button", { name: say("settings.phones.close"), exact: true })
        .boundingBox();
      assert.ok(failed !== null && close !== null);
      assert.ok(failed.y + failed.height <= close.y, "The person has to scroll to see it");
    } finally {
      await app.close();
    }
  },
);

void test(
  "a contrast theme of the system leaves the code's picture dark on light",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const app = await startApp(
      freshFolder("phones-contrast"),
      { language: "en", appearance: "dark", phones: { on: true } },
      HERE,
    );
    try {
      await openSettings(app.page, "phones");
      await app.page.emulateMedia({ colorScheme: "dark", forcedColors: "active" });
      await press(app.page, say("settings.phones.showCode"));
      const text = await app.page.locator("[data-part=phone-code]").innerText();
      assert.deepEqual(await squaresDrawn(app.page), qrSquares(text));
    } finally {
      await app.close();
    }
  },
);

void test("a code past its time leaves the panel, which asks for a new one", LIMIT, async () => {
  const say = messagesOf("en");
  const app = await startApp(
    freshFolder("phones-ended"),
    { language: "en", appearance: "dark", phones: { on: true } },
    HERE,
  );
  try {
    await app.page.clock.install();
    await openSettings(app.page, "phones");
    await codeShown(app.page, say);
    await shown(app.page.locator("[data-part=dialog-shade]"));
    await app.page.clock.fastForward(5 * 60_000 + 1000);
    const panel = app.page.getByRole("dialog", { name: say("settings.phones.add"), exact: true });
    await shown(panel.getByText(say("settings.phones.codeEnded")));
    assert.equal(await panel.locator("[data-part=phone-code], [data-part=phone-qr]").count(), 0);
    assert.equal(await panel.getByText(say("settings.phones.codeDescription")).count(), 0);
    await shown(panel.getByRole("button", { name: say("settings.phones.newCode") }));
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
