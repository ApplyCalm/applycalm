// Settings' Outside agents in the real app (ARCHITECTURE §3.7): what each row says and does, also
// when something is in the way. Pictures in dist/e2e/outside-agents.
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdirSync, renameSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { outsideAgent } from "../outside-agent.ts";
import { freshFolder, LIMIT, openSettings, shown, shownWhen, startApp, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";
import {
  BOTH,
  brokeOnPurpose,
  button,
  choice,
  connected,
  dismissError,
  type Look,
  notedStatus,
  noteStatus,
  type Shot,
  shotsOf,
} from "./outside-steps.ts";

const neverInFront = watchFront();

interface Open {
  readonly look: Look;
  readonly page: Page;
  readonly say: Say;
  readonly userData: string;
  readonly shot: Shot;
}

/** Runs `body` in each language, with the section open. */
function inBoth(name: string, body: (open: Open) => Promise<void>) {
  for (const look of BOTH)
    void test(`in ${look.language}, ${name}`, LIMIT, async () => {
      const userData = freshFolder(
        `outside-${name.replace(/\W+/g, "-").slice(0, 30)}-${look.language}`,
      );
      await inSection(await startApp(userData, look), userData, look, body);
    });
}

async function inSection(
  app: Awaited<ReturnType<typeof startApp>>,
  userData: string,
  look: Look,
  body: (open: Open) => Promise<void>,
) {
  const { page } = app;
  try {
    await openSettings(page, "outside");
    await shown(choice(page, messagesOf(look.language), "off"));
    await body({ look, page, say: messagesOf(look.language), userData, shot: shotsOf(page, look) });
  } finally {
    await app.close();
  }
}

const isChosen = (page: Page, say: Say, which: "on" | "off") =>
  choice(page, say, which).isChecked();

/** Moves the keyboard back from the control after `name`'s, so its button shows its ring. */
async function focusByKeys(page: Page, name: string) {
  await button(page, name).focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  assert.equal(
    await button(page, name).evaluate(
      (at) => at === document.activeElement && at.matches(":focus-visible"),
    ),
    true,
  );
}

/** The side of its box on which the first line of `text` starts. */
const startsAt = (text: Locator) =>
  text.evaluate((box) => {
    const first = document.createRange();
    first.setStart(box.firstChild ?? box, 0);
    first.setEnd(box.firstChild ?? box, 1);
    const { left, right } = box.getBoundingClientRect();
    return first.getBoundingClientRect().left > (left + right) / 2 ? "right" : "left";
  });

// The journey of this section, which the check on journeys reads as it stands here.
for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, the key shows only when the person asks, and the text can be read`,
    LIMIT,
    async () => {
      const userData = freshFolder(`outside-key-${language}`);
      const appearance = language === "ar" ? "dark" : "light";
      const app = await startApp(userData, { language, appearance });
      await inSection(app, userData, { language, appearance }, showsKeyAndText);
    },
  );

async function showsKeyAndText({ look, page, say, userData, shot }: Open) {
  await choice(page, say, "on").click();
  await shown(button(page, say("settings.outside.copyText")));
  await noteStatus(page, say("pack.copied"), "[data-part=outside-text]");
  const { key, text } = await connected(page, say, userData);
  assert.equal(await notedStatus(page), "without", "the button says so");
  await shown(button(page, say("settings.outside.copyText")));
  const body = page.locator("body");
  assert.ok(!(await body.innerText()).includes(key), "the key is hidden");
  await shot("settings");
  await button(page, say("settings.outside.showKey")).click();
  const read = page.getByText(key, { exact: true });
  await shown(read);
  await shot("key-shown", read);
  await openSettings(page, "data");
  await openSettings(page, "outside");
  await shown(button(page, say("settings.outside.showKey")));
  assert.ok(!(await body.innerText()).includes(key), "leaving the page hides it again");
  await button(page, say("settings.outside.showText")).click();
  const setup = page.locator("[data-part=outside-text]");
  await shown(setup);
  assert.equal(await setup.innerText(), text);
  assert.equal(await startsAt(setup), look.language === "ar" ? "right" : "left");
  await shot("text-shown");
  await button(page, say("settings.outside.hideText")).click();
  await shown(setup, { state: "detached" });
  await button(page, say("settings.outside.showText")).click();
  await shown(setup);
  await openSettings(page, "data");
  await openSettings(page, "outside");
  // The text holds the key too.
  await shown(setup, { state: "detached" });
  await focusByKeys(page, say("settings.outside.showText"));
  await shot("focus-text");
  await focusByKeys(page, say("settings.outside.showKey"));
  await shot("focus-key", button(page, say("settings.outside.showKey")));
}

inBoth("a copy that fails says so and shows the text", async ({ page, say, userData, shot }) => {
  await choice(page, say, "on").click();
  // The test build's clipboard is this file.
  const copied = join(userData, "copied");
  rmSync(copied, { force: true });
  mkdirSync(copied);
  await button(page, say("settings.outside.copyText")).click();
  await shown(page.getByRole("alert").getByText(say("settings.outside.copyFailed")));
  await shown(page.locator("[data-part=outside-text]"));
  await shot("copy-failed");
  // The person leaves before this copy has failed, so nothing of it waits for them.
  await button(page, say("settings.outside.hideText")).click();
  await button(page, say("settings.outside.copyText")).evaluate((copy) => {
    if (copy instanceof HTMLElement) copy.click();
    location.hash = "#settings/data";
  });
  await shownWhen(page, () => location.hash === "#settings/data", {});
  await openSettings(page, "outside");
  await shown(button(page, say("settings.outside.showText")));
  assert.equal(await page.locator("[data-part=outside-text]").count(), 0);
  assert.equal(await page.getByText(say("settings.outside.copyFailed")).count(), 0);
  rmdirSync(copied);
});

inBoth("an address another program took can be tried again or left", async (open) => {
  const { page, say, userData, shot } = open;
  await choice(page, say, "on").click();
  const old = await connected(page, say, userData);
  await choice(page, say, "off").click();
  await shown(button(page, say("settings.outside.showKey")), { state: "detached" });
  const other = createServer();
  const taken = async () => {
    other.listen(Number(new URL(old.address).port), "127.0.0.1");
    await once(other, "listening");
  };
  const left = () => new Promise((done) => other.close(done));
  await taken();
  try {
    await choice(page, say, "on").click();
    const said = page.getByText(say("settings.outside.portTaken"));
    await shown(said);
    await shown(page.getByText(say("settings.outside.portTakenHelp")));
    await shown(page.getByText(say("settings.outside.portTakenUnknown")));
    await focusByKeys(page, say("settings.outside.tryAgain"));
    await shot("port-taken");
    await left();
    await button(page, say("settings.outside.tryAgain")).click();
    await shown(said, { state: "detached" });
    assert.deepEqual(await connected(page, say, userData), old, "nothing changed for the agents");
    await choice(page, say, "off").click();
    await shown(button(page, say("settings.outside.showKey")), { state: "detached" });
    await taken();
    await choice(page, say, "on").click();
    await button(page, say("settings.outside.otherPort")).click();
    const now = await connected(page, say, userData);
    assert.notEqual(now.address, old.address);
    assert.notEqual(now.key, old.key);
    await outsideAgent(now);
  } finally {
    await left();
  }
});

inBoth("a damaged key says that it did not start, and Revoke makes a new one", async (open) => {
  const { page, say, userData, shot } = open;
  writeFileSync(join(userData, "outside-agents.json"), "{");
  await choice(page, say, "on").click();
  await shown(page.getByText(say("settings.outside.notStarted")));
  await dismissError(page, say);
  // The error comes back only when the button tried again.
  await button(page, say("settings.outside.tryAgain")).click();
  await dismissError(page, say);
  await shown(page.getByText(say("settings.outside.notStarted")));
  await shot("not-started");
  await revoke(page, say);
  const now = await connected(page, say, userData);
  await outsideAgent(now);
  brokeOnPurpose(userData, /does not hold what ApplyCalm keeps/, now.key);
});

/** Presses Revoke, and yes to its question. */
async function revoke(page: Page, say: Say, shot?: Shot) {
  await button(page, say("settings.outside.revoke")).click();
  const asks = page.getByRole("alertdialog", { name: say("settings.outside.revokeAsk") });
  await shown(asks);
  await shot?.("revoke");
  await asks.getByRole("button", { name: say("settings.outside.revoke") }).click();
  await shown(asks, { state: "detached" });
}

inBoth("Revoke cuts off every agent, and says so when the old key stays", async (open) => {
  const { page, say, userData, shot } = open;
  await choice(page, say, "on").click();
  const old = await connected(page, say, userData);
  const agent = await outsideAgent(old);
  await revoke(page, say, shot);
  const revoked = page.getByRole("status").getByText(say("settings.outside.revoked"));
  await shown(revoked);
  await shot("revoked", revoked);
  const now = await connected(page, say, userData);
  assert.equal(now.address, old.address);
  assert.notEqual(now.key, old.key);
  await assert.rejects(agent.stateOf(1));
  await assert.rejects(outsideAgent(old), /answered 401/);
  await outsideAgent(now);

  // A folder in the key's place can't be deleted as a file is.
  const file = join(userData, "outside-agents.json");
  const aside = join(userData, "aside.json");
  renameSync(file, aside);
  mkdirSync(file);
  await revoke(page, say);
  await shown(page.getByText(say("settings.outside.revokeNotSaved")));
  await assert.rejects(outsideAgent(now));
  await shot("revoke-not-saved");
  rmdirSync(file);
  renameSync(aside, file);
  await revoke(page, say);
  assert.notEqual((await connected(page, say, userData)).key, now.key);
  await assert.rejects(outsideAgent(now), /answered 401/);
});

inBoth("the word of a Revoke comes with the new key", async ({ page, say, userData }) => {
  await choice(page, say, "on").click();
  const old = await connected(page, say, userData);
  await button(page, say("settings.outside.showKey")).click();
  await shown(page.locator("[data-part=outside-key]"));
  await noteStatus(page, say("settings.outside.revoked"), "[data-part=outside-key]");
  await revoke(page, say);
  assert.equal(await notedStatus(page), "without", "the old key still showed");
  assert.notEqual((await connected(page, say, userData)).key, old.key);
});

inBoth("an Off can be tried again beside a key that can't be deleted", async (open) => {
  const { page, say, userData, shot } = open;
  await choice(page, say, "on").click();
  const { key: old } = await connected(page, say, userData);
  const [file, inTheWay] = [
    join(userData, "outside-agents.json"),
    join(userData, "settings.json.next"),
  ];
  rmSync(file);
  mkdirSync(file);
  mkdirSync(inTheWay);
  await revoke(page, say);
  const [key, off] = [
    page.getByText(say("settings.outside.revokeNotSaved")),
    page.getByText(say("settings.outside.offNotSaved")),
  ];
  await shown(key);
  await choice(page, say, "off").click();
  await shown(off);
  await shown(key);
  assert.equal(await isChosen(page, say, "off"), true);
  await dismissError(page, say);
  await shot("off-and-key-not-saved");
  rmdirSync(inTheWay);
  await button(page, say("settings.outside.tryAgain")).click();
  await shown(off, { state: "detached" });
  await shown(key);
  rmdirSync(file);
  await revoke(page, say);
  await shown(key, { state: "detached" });
  assert.equal(await isChosen(page, say, "off"), true);
  brokeOnPurpose(userData, /EISDIR|EPERM|EACCES/, old);
});

inBoth("an Off that can't be saved shows as Off and can be tried again", async (open) => {
  const { page, say, userData, shot } = open;
  await choice(page, say, "on").click();
  const now = await connected(page, say, userData);
  // A folder where the settings are written first.
  const inTheWay = join(userData, "settings.json.next");
  mkdirSync(inTheWay);
  await choice(page, say, "off").click();
  const said = page.getByText(say("settings.outside.offNotSaved"));
  await shown(said);
  assert.equal(await isChosen(page, say, "off"), true);
  await assert.rejects(outsideAgent(now));
  await shot("not-saved");
  rmdirSync(inTheWay);
  await button(page, say("settings.outside.tryAgain")).click();
  await shown(said, { state: "detached" });
  assert.equal(await isChosen(page, say, "off"), true);
});

void test("the app never came to the front while the tests ran", neverInFront);
