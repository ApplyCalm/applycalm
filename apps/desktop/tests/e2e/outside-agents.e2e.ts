// An agent outside ApplyCalm connects with the text Settings gives and suggests jobs, in the real
// app (ARCHITECTURE §3.7). The agent is scripted. Pictures in dist/e2e/outside-agents.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import type { Language } from "../../src/shared/settings.ts";
import { outsideAgent, refusalOf, standingOf } from "../outside-agent.ts";
import {
  assertNoErrorsLogged,
  freshFolder,
  LIMIT,
  openSettings,
  type RunningApp,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  watchFront,
} from "./app.ts";
import { cardOf, closeForms, on, press } from "./approval-steps.ts";
import { attachmentShot } from "./fit-steps.ts";
import { runsShown } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { told, untilTold } from "./notice-steps.ts";

const neverInFront = watchFront();
after(closeForms);
const SHOTS = join(import.meta.dirname, "../../dist/e2e/outside-agents");
mkdirSync(SHOTS, { recursive: true });
const WIDE = { width: 1280, height: 800 };
const NARROW = { width: 960, height: 640 };

// Made-up data only (AGENTS.md, rule 8).
const JOBS = {
  en: {
    first: { company: "Harbor Grid", role: "Product Designer" },
    second: { company: "Tern Instruments", role: "Interface Designer" },
  },
  ar: {
    first: { company: "شبكة الميناء", role: "مصممة منتجات" },
    second: { company: "أجهزة الخرشنة", role: "مصممة واجهات" },
  },
} as const;
const LINK = "https://harbor-grid.example/jobs/7";
const DRAFT = "https://jobs.example.com/half-written";

interface Look {
  readonly language: Language;
  readonly appearance: "light" | "dark";
}
const LOOKS = [
  { language: "en", appearance: "light" },
  { language: "ar", appearance: "dark" },
  { language: "en", appearance: "dark" },
  { language: "ar", appearance: "light" },
] as const satisfies readonly Look[];

const shotsOf =
  (page: Page, { language, appearance }: Look) =>
  async (name: string) => {
    for (const [size, end] of [
      [NARROW, "-narrow"],
      [WIDE, ""],
    ] as const) {
      await setPageSize(page, size);
      await shownWhen(page, ({ width }) => innerWidth === width, size);
      await attachmentShot(page, join(SHOTS, `${name}-${language}-${appearance}${end}.png`));
    }
  };

const goTo = (page: Page, hash: string) =>
  page.evaluate((address) => {
    location.hash = address;
  }, hash);

const choice = (page: Page, say: Say, which: "on" | "off") =>
  page
    .getByRole("radiogroup", { name: say("settings.outside.access") })
    .getByRole("radio", { name: say(`settings.outside.${which}`), exact: true });

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** Copies the text as the person does, and reads from it what an agent would. */
async function connected(page: Page, say: Say, folder: string) {
  const copied = join(folder, "copied");
  rmSync(copied, { force: true });
  await button(page, say("settings.outside.copyText")).click();
  await shown(button(page, say("pack.copied")));
  const text = readFileSync(copied, "utf8");
  const [, address] = /^url = "(\S+)"$/m.exec(text) ?? [];
  const [, key] = /Authorization = "Bearer (\S+)"/.exec(text) ?? [];
  assert.ok(address !== undefined && key !== undefined, text);
  return { address, key };
}

/** The row of the sidebar that leads to the card. */
const row = (page: Page) => page.locator("[data-part=outside-job]");
const feedOf = (page: Page) => page.locator("[data-part=feed]");

const nameOf = (say: Say, { company, role }: { readonly company: string; readonly role: string }) =>
  say("feed.lookedName", { role: `\u2068${role}\u2069`, company: `\u2068${company}\u2069` });

/** In a small window the button of the hidden sidebar says that a job waits, and leads to it. */
async function marksButton(page: Page, say: Say, role: string) {
  await setPageSize(page, NARROW);
  const marked = button(page, say("outsideJob.showSidebar"));
  await shown(marked);
  await shown(page.locator("[data-part=sidebar-waits]"));
  await marked.click();
  await shown(page.locator("[data-overlay]").getByText(role, { exact: true }));
  await page.keyboard.press("Escape");
  await shown(page.locator("[data-overlay]"), { state: "detached" });
}

/** Says yes to the first job and opens it, where nothing has started. */
async function addsIt({ page }: RunningApp, say: Say, name: string) {
  await press(cardOf(page), say("approval.addApplication"));
  await shown(page.getByText(say("outsideJob.added"), { exact: true }));
  await shown(row(page), { state: "detached" });
  await shown(page.locator("[data-part=sidebar-waits]"), { state: "detached" });
  await page.getByRole("status").getByRole("link", { name, exact: true }).click();
  await shown(feedOf(page).getByText(say("feed.suggestedOutside"), { exact: true }));
  await shown(page.getByText(say("run.ended.notStarted"), { exact: true }));
  assert.deepEqual(await runsShown(page), []);
}

for (const look of LOOKS)
  void test(
    `in ${look.language} and ${look.appearance}, an agent outside the app suggests a job, and only the person's yes adds it`,
    LIMIT,
    async () => {
      const { first, second } = JOBS[look.language];
      const userData = freshFolder(`outside-${look.language}-${look.appearance}`);
      const app = await startApp(userData, look);
      const { page } = app;
      const say = messagesOf(look.language);
      const shot = shotsOf(page, look);
      try {
        await openSettings(page, "outside");
        await shown(choice(page, say, "off"));
        assert.equal(await choice(page, say, "off").isChecked(), true, "it is off by default");
        assert.equal(existsSync(join(userData, "outside-agents.json")), false);
        await shot("settings-off");
        await choice(page, say, "on").click();
        const agent = await outsideAgent(await connected(page, say, userData));
        await shot("settings");

        await goTo(page, "#applications");
        const came = agent.propose({ ...first, link: LINK });
        await shown(row(page).getByText(first.role, { exact: true }));
        await untilTold(userData, 1);
        const body = say("notice.about", first);
        assert.deepEqual(told(userData), [{ title: say("notice.outsideJob"), body, sound: false }]);
        await marksButton(page, say, first.role);
        await shot("sidebar");
        writeFileSync(join(userData, "notice-press"), "several");
        await shownWhen(page, () => location.hash === "#workspace/new", {});
        const card = cardOf(page);
        await shown(card.getByRole("heading", { name: say("outsideJob.asks") }));
        for (const text of [first.role, first.company, LINK])
          await shown(card.getByText(text, { exact: true }).first());
        await on(card, say("approval.addApplication"));
        await shot("card");
        await addsIt(app, say, nameOf(say, first));
        await shot("added");
        // On a slow computer the call can end before the yes. The number then leads to its state.
        const { proposal } = await standingOf(came);
        assert.deepEqual(await agent.stateOf(proposal), { proposal, state: "needs_you" });

        await goTo(page, "#workspace/new");
        const box = page.locator("#composer");
        await box.fill(DRAFT);
        const again = agent.propose(second);
        await shown(card.getByText(second.role, { exact: true }));
        assert.equal(await box.inputValue(), DRAFT);
        assert.equal(
          await page.evaluate(() => document.activeElement?.id),
          "composer",
          "a card that comes leaves the person's typing alone",
        );
        await on(card, say("approval.addNothing"));
        await press(card, say("approval.addNothing"));
        const refused = say("outsideJob.refused", { name: nameOf(say, second) });
        await shown(page.getByText(refused, { exact: true }));
        await again;
        assert.match(await refusalOf(agent.propose(second)), /said no to this job/);
        await shot("refused");
      } finally {
        await app.close();
      }
      assertNoErrorsLogged(userData);
    },
  );

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, Outside agents is off until the person turns it on, and Revoke cuts off every agent`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const userData = freshFolder(`outside-revoke-${language}`);
      const app = await startApp(userData, { language, appearance: "light" });
      const { page } = app;
      const shot = shotsOf(page, { language, appearance: "light" });
      try {
        await openSettings(page, "outside");
        await choice(page, say, "on").click();
        const old = await connected(page, say, userData);
        const agent = await outsideAgent(old);
        await button(page, say("settings.outside.revoke")).click();
        const asks = page.getByRole("alertdialog", { name: say("settings.outside.revokeAsk") });
        await shown(asks);
        await shot("revoke");
        await asks.getByRole("button", { name: say("settings.outside.revoke") }).click();
        await shown(page.getByText(old.key, { exact: true }), { state: "detached" });
        const now = await connected(page, say, userData);
        assert.equal(now.address, old.address);
        assert.notEqual(now.key, old.key);
        await assert.rejects(agent.stateOf(1));
        await assert.rejects(outsideAgent(old), /answered 401/);
        await outsideAgent(now);

        // A folder where the settings are written first.
        const inTheWay = join(userData, "settings.json.next");
        mkdirSync(inTheWay);
        await choice(page, say, "off").click();
        await shown(page.getByText(say("settings.outside.offNotSaved")));
        await assert.rejects(outsideAgent(now));
        await shot("not-saved");
        rmdirSync(inTheWay);
        await choice(page, say, "off").click();
        await shown(page.getByText(say("settings.outside.offNotSaved")), { state: "detached" });
        assert.equal(await choice(page, say, "off").isChecked(), true);
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
