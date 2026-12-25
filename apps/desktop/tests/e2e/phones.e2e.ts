// Settings' Phones with a scripted phone, on this computer's own address (ARCHITECTURE §8): the
// person turns Phone access on, shows a code, allows a phone by its six digits, refuses another
// one and removes the first. A used code, an old one, a wrong key and a removed phone get nothing.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phones
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "playwright-core";
import type { Invite } from "@applycalm/core/phone-link/invite";
import { nodeCrypto } from "@applycalm/core/phone-link/node-crypto";
import { hearsPast, scriptedPhone, type ScriptedPhone } from "../scripted-phone.ts";
import { qrSquares } from "../../src/renderer/settings/phones/qr-squares.ts";
import { freshFolder, LIMIT, openSettings, shown, startApp, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";
import {
  allowed,
  asks,
  codeCopied,
  codeInPanel,
  codeShown,
  HERE,
  pairOne,
  phoneRow,
  press,
  removePhone,
  squaresDrawn,
} from "./phone-steps.ts";

const neverInFront = watchFront();
/** Each phone's name is in the other language than the page, so its direction is its own. */
const NAMES = { en: "هاتف رنا", ar: "Rana's phone (2)" } as const;

async function refused(phone: ScriptedPhone, again: "digits" | "list" = "digits"): Promise<void> {
  assert.deepEqual(await hearsPast(again, phone), { type: "pair", state: "refused" });
  assert.deepEqual(await phone.next(), { type: "closed" });
}

async function codeRefused(invite: Invite): Promise<void> {
  const phone = scriptedPhone(invite);
  assert.deepEqual(await phone.next(), { type: "opened" });
  await phone.ask("Another phone");
  await refused(phone);
}

/** An old code, a wrong key and a phone the person refuses, none of which gets in. */
async function othersStayOut(page: Page, say: Say, folder: string): Promise<void> {
  const old = await codeShown(page, say, folder);
  const wrong = scriptedPhone({ ...old, key: nodeCrypto.newKeyPair().publicKey });
  assert.deepEqual(await wrong.next(), { type: "closed" });
  await press(page, say("settings.phones.close"));
  await codeRefused(old);
  const other = await asks(page, say, await codeShown(page, say, folder), "Another phone");
  await press(page, say("settings.phones.refuse"));
  await refused(other);
  // One that leaves before the answer says so, and New code goes on from there.
  const hasty = await asks(page, say, await codeShown(page, say, folder), "Hasty phone");
  hasty.leave();
  const left = page.getByRole("dialog", { name: say("settings.phones.gone"), exact: true });
  await shown(left);
  await press(page, say("settings.phones.newCode"));
  const unseen = await asks(page, say, await codeInPanel(page, say, folder), "Unseen phone");
  // The person goes to another section, and nobody looks at the question any more.
  await page.evaluate(() => {
    location.hash = "settings/general";
  });
  await refused(unseen);
  await openSettings(page, "phones");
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
      let paired: Awaited<ReturnType<typeof pairOne>>;
      try {
        paired = await pairOne(first.page, say, folder, name);
        // The code is good for no other phone.
        await codeRefused(paired.invite);
        await othersStayOut(first.page, say, folder);
      } finally {
        await first.close();
      }
      assert.deepEqual(await hearsPast("list", paired.phone), { type: "closed" });
      const app = await startApp(folder, undefined, HERE);
      try {
        // Nobody opened Settings yet, and the phone finds the computer where it was.
        const phone = scriptedPhone(paired.invite, paired.phone.own);
        assert.deepEqual(await phone.next(), { type: "opened" });
        await allowed(phone);
        await openSettings(app.page, "phones");
        await shown(phoneRow(app.page, name).getByText(say("settings.phones.here")));
        await shown(app.page.getByText(say("settings.phones.yoursCan")));
        await removePhone(app.page, say, name);
        await refused(phone, "list");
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
    await shown(app.page.getByText(say("settings.phones.sectionDescription")));
    const show = app.page.getByRole("button", { name: say("settings.phones.showCode") });
    assert.equal(await show.count(), 0);
  } finally {
    await app.close();
  }
});

void test(
  "a contrast theme of the system leaves the code's picture dark on light",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("phones-contrast");
    const app = await startApp(
      folder,
      { language: "en", appearance: "dark", phones: { on: true } },
      HERE,
    );
    try {
      await openSettings(app.page, "phones");
      await app.page.emulateMedia({ colorScheme: "dark", forcedColors: "active" });
      await press(app.page, say("settings.phones.showCode"));
      const drawn = await squaresDrawn(app.page);
      // The design review knows no contrast theme, and the picture stays as it was drawn.
      await app.page.emulateMedia({ colorScheme: "dark", forcedColors: "none" });
      assert.deepEqual(drawn, qrSquares(await codeCopied(app.page, say, folder)));
    } finally {
      await app.close();
    }
  },
);

void test("a code past its time leaves the panel, which asks for a new one", LIMIT, async () => {
  const say = messagesOf("en");
  const folder = freshFolder("phones-ended");
  const app = await startApp(
    folder,
    { language: "en", appearance: "dark", phones: { on: true } },
    HERE,
  );
  try {
    await app.page.clock.install();
    await openSettings(app.page, "phones");
    await codeShown(app.page, say, folder);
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
