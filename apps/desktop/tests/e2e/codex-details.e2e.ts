// The email and plan of a Codex account, which Settings shows only after the person says so, and
// the colour that tells one account from another in Settings and in the agent's picker. In English
// and Arabic, on a stand-in Codex.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts codex-details
import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Locator, Page } from "playwright-core";
import type { Appearance, Language } from "../../src/shared/settings.ts";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { firstTurnCalls, send } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const WORK = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
const SIDE = "codex-33333333-1111-4111-8111-111111111111";
const shots = join(import.meta.dirname, "../../dist/e2e/codex-details");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const EMAIL = "rana.work@example.com";

/** A folder a person named, signed in with ChatGPT. The stand-in Codex says `who` it is. */
function homeOf(name: string, who: object): string {
  const home = realpathSync(freshFolder(name));
  chmodSync(home, 0o700);
  writeFileSync(join(home, "test-login"), "chatgpt");
  writeFileSync(join(home, "plain-model"), "");
  writeFileSync(join(home, "test-account"), JSON.stringify(who));
  return home;
}

async function setup(language: Language, appearance: Appearance, codexAccount?: string) {
  const folder = freshFolder("details");
  const calls = firstTurnCalls(forms.pageUrl("greenhouse")).slice(0, 1);
  const work = homeOf("work", { email: EMAIL, planType: "team" });
  writeFileSync(fakeHarnessFile(folder), JSON.stringify({ turns: [{ calls, waits: true }] }));
  const app = await startApp(
    folder,
    {
      language,
      appearance,
      codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
      ...(codexAccount === undefined ? {} : { codexAccount }),
      codexAccounts: [
        { id: WORK, name: "Work", home: work },
        { id: SIDE, name: "Side", home: homeOf("side", { email: null }) },
      ],
    },
    { CODEX_HOME: homeOf("own", { email: "rana@example.com", planType: "plus" }) },
  );
  return { app, folder, work, say: messagesOf(language) };
}

/** One added account, in the folder of the person's own Codex. */
async function setupShared() {
  const home = homeOf("shared", { email: EMAIL, planType: "team" });
  const app = await startApp(
    freshFolder("details-shared"),
    {
      language: "en",
      appearance: "light",
      codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
      codexAccounts: [{ id: WORK, name: "Work", home }],
    },
    { CODEX_HOME: home },
  );
  return { app, home, say: messagesOf("en") };
}

const detail = (page: Page) => page.locator("[data-part=provider-detail]");
const details = (page: Page) => detail(page).locator("[data-part=account-details]");

async function open(page: Page, account?: string): Promise<void> {
  await page.evaluate(
    (to) => {
      location.hash = to;
    },
    `settings/codex${account === undefined ? "" : `/${account}`}`,
  );
}

const press = (page: Page, say: Say, key: string) =>
  details(page)
    .getByRole("button", { name: say(key) })
    .click();

async function signOut(page: Page, say: Say): Promise<void> {
  const name = say("settings.providers.signOut");
  await detail(page).getByRole("button", { name, exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name, exact: true }).click();
}

/** The words ApplyCalm wrote to the disk under `folder`, read as text whatever the file holds. */
function written(folder: string): string {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => readFileSync(join(entry.parentPath, entry.name), "latin1"))
    .join("\n");
}

/** Gives the account on the page the colour `name`, and waits until the page says so. */
async function colour(page: Page, name: string): Promise<void> {
  const row = detail(page).locator("[data-part=account-colour]");
  await row.getByRole("radio", { name, exact: true }).click();
  await shown(row.getByRole("radio", { name, exact: true, checked: true }));
  await shown(row.getByText(name, { exact: true }));
}

for (const [language, appearance] of [
  ["en", "light"],
  ["en", "dark"],
  ["ar", "light"],
  ["ar", "dark"],
] as const) {
  const name = `${language}-${appearance}`;
  void test(
    `an account's email and plan show only once the person asks, and stay off the disk (${name})`,
    LIMIT,
    async () => {
      const { app, folder, work, say } = await setup(language, appearance);
      const { page } = app;
      const plan = say("settings.providers.planLine", {
        plan: say("settings.providers.plans.business"),
      });
      try {
        await open(page, WORK);
        await shown(details(page).getByText(say("settings.providers.detailsAsk")));
        // Before the yes, the page's own answer from Codex holds no email either.
        const before = await page.evaluate((id) => window.applycalm.getCodexOverview(id), WORK);
        assert.equal(before.details, undefined);
        assert.equal(await page.getByText(EMAIL).count(), 0);
        await attachmentShot(page, join(shots, `${name}-ask.png`));

        await press(page, say, "settings.providers.detailsShow");
        await shown(details(page).getByText(EMAIL, { exact: true }));
        await shown(details(page).getByText(plan, { exact: true }));
        const focused = details(page).getByRole("button", {
          name: say("settings.providers.detailsHide"),
        });
        assert.ok(await focused.evaluate((button) => button === document.activeElement));
        await colour(page, say("settings.providers.colours.teal"));
        await attachmentShot(page, join(shots, `${name}-shown.png`));

        // The yes is this account's alone. Another one asks for itself, and may give nothing.
        await open(page, SIDE);
        await shown(details(page).getByText(say("settings.providers.detailsAsk")));
        await press(page, say, "settings.providers.detailsShow");
        await shown(details(page).getByText(say("settings.providers.detailsNone")));
        await attachmentShot(page, join(shots, `${name}-none.png`));

        assert.ok(!written(folder).includes(EMAIL), "a file of ApplyCalm's holds the email");

        // Codex names the account and then fails, so no email is on its way.
        await open(page, WORK);
        await shown(details(page).getByText(EMAIL, { exact: true }));
        writeFileSync(join(work, "no-models"), "");
        await page.getByRole("button", { name: say("settings.providers.refresh") }).click();
        await shown(details(page).getByText(say("settings.providers.detailsFailed")));
        await press(page, say, "settings.providers.detailsHide");
        await shown(details(page).getByText(say("settings.providers.detailsAsk")));
        assert.equal(await page.getByText(EMAIL).count(), 0);

        // The yes ends with the sign-in it was given for, as the next may be another person's.
        rmSync(join(work, "no-models"));
        await press(page, say, "settings.providers.detailsShow");
        await shown(details(page).getByText(EMAIL, { exact: true }));
        await signOut(page, say);
        await shown(details(page), { state: "detached" });
        writeFileSync(join(work, "test-login"), "chatgpt");
        await page.getByRole("button", { name: say("settings.providers.refresh") }).click();
        await shown(details(page).getByText(say("settings.providers.detailsAsk")));
        assert.equal(await page.getByText(EMAIL).count(), 0);
      } finally {
        await app.close();
      }
      assert.ok(existsSync(join(folder, "settings.json")));
      assert.ok(!written(folder).includes(EMAIL), "a file of ApplyCalm's holds the email");
    },
  );
}

void test("a sign-out takes back the yes of each account on that sign-in", LIMIT, async () => {
  const { app, home, say } = await setupShared();
  const { page } = app;
  try {
    for (const account of [undefined, WORK]) {
      await open(page, account);
      await press(page, say, "settings.providers.detailsShow");
      await shown(details(page).getByText(EMAIL, { exact: true }));
    }
    await signOut(page, say);
    await shown(details(page), { state: "detached" });
    // The next person signs in, and neither page shows whose the sign-in is.
    writeFileSync(join(home, "test-login"), "chatgpt");
    await page.getByRole("button", { name: say("settings.providers.refresh") }).click();
    for (const account of [WORK, undefined]) {
      await open(page, account);
      await shown(details(page).getByText(say("settings.providers.detailsAsk")));
      const read = await page.evaluate(
        (id) => window.applycalm.getCodexOverview(id),
        account ?? null,
      );
      assert.equal(read.details, undefined);
      assert.equal(await page.getByText(EMAIL).count(), 0);
    }
  } finally {
    await app.close();
  }
});

const dotOf = (part: Locator) => part.locator("[data-colour]");

for (const [language, appearance] of [
  ["en", "light"],
  ["en", "dark"],
  ["ar", "light"],
  ["ar", "dark"],
] as const) {
  const name = `${language}-${appearance}`;
  void test(
    `the colour given to a Codex account marks it in the agent's picker (${name})`,
    LIMIT,
    async () => {
      const { app, say } = await setup(language, appearance, WORK);
      const { page } = app;
      const own = say("composer.ownCodex");
      try {
        await open(page, WORK);
        await colour(page, say("settings.providers.colours.teal"));
        await open(page);
        await colour(page, say("settings.providers.colours.purple"));
        const listed = page.locator("[data-part=providers]");
        await shown(dotOf(listed.getByRole("link", { name: "Work" })));

        await page.evaluate(() => {
          location.hash = "workspace";
        });
        await send(page, say, forms.pageUrl("employer"));
        const picker = page.locator("[data-part=agent-picker]");
        await shown(dotOf(picker), { timeout: STEP_MS });
        assert.equal(await dotOf(picker).getAttribute("data-colour"), "teal");
        await picker.click();
        const menu = page.locator("[data-part=agent-popup]");
        const rail = menu.locator("[data-part=agent-providers]");
        const railColour = (account: string) =>
          dotOf(rail.getByRole("button", { name: account, exact: true }));
        await shown(railColour("Work"));
        assert.equal(await railColour("Work").getAttribute("data-colour"), "teal");
        assert.equal(await railColour(own).getAttribute("data-colour"), "purple");
        // An account with no colour keeps the plain look it had.
        assert.equal(await railColour("Side").count(), 0);
        const rows = menu.getByRole("option");
        assert.equal(await dotOf(rows.filter({ hasText: "Work" })).count(), 1);
        assert.equal(await dotOf(rows.filter({ hasText: "Side" })).count(), 0);
        await attachmentShot(page, join(shots, `${name}-picker.png`));
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
