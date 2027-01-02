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
import type { Locator, Page } from "playwright-core";
import { KEY_CODEX } from "../key-codex-program.ts";
import type { Appearance, Language } from "../../src/shared/settings.ts";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { isShut } from "./unseen.ts";
import { attachmentShot } from "./fit-steps.ts";
import { firstTurnCalls, send } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { until } from "./until.ts";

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
      codexPath: KEY_CODEX,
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
      codexPath: KEY_CODEX,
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

/**
 * The words ApplyCalm wrote to the disk under `folder`, read as text whatever the file holds. While
 * it runs, Windows keeps files of Chromium's shut, and those are read once it closed.
 */
function written(folder: string, runs: boolean): string {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((path) => !runs || !isShut(path))
    .map((path) => readFileSync(path, "latin1"))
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
        // With nothing to hide, the button says what it does: Codex is asked no more.
        await shown(
          details(page).getByRole("button", { name: say("settings.providers.detailsStop") }),
        );
        await attachmentShot(page, join(shots, `${name}-none.png`));
        await setPageSize(page, { width: 960, height: 768 });
        await details(page).evaluate((row) => row.scrollIntoView({ block: "center" }));
        await shown(details(page).getByText(say("settings.providers.detailsNone")));
        await attachmentShot(page, join(shots, `${name}-none-narrow.png`));

        assert.ok(!written(folder, true).includes(EMAIL), "a file of ApplyCalm's holds the email");

        // Codex names the account and then fails, so no email is on its way.
        await open(page, WORK);
        await shown(details(page).getByText(EMAIL, { exact: true }));
        writeFileSync(join(work, "no-models"), "");
        await page.getByRole("button", { name: say("settings.providers.refresh") }).click();
        await shown(details(page).getByText(say("settings.providers.detailsFailed")));
        await press(page, say, "settings.providers.detailsStop");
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
      assert.ok(!written(folder, false).includes(EMAIL), "a file of ApplyCalm's holds the email");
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

/** The accounts whose email and plan the main process may still show. */
const saidYes = (page: Page) =>
  page.evaluate(async () => {
    const { settings } = await window.applycalm.getSettings();
    const added = (settings.codexAccounts ?? []).filter((item) => item.showDetails === true);
    return [
      ...(settings.ownCodex?.showDetails === true ? ["own"] : []),
      ...added.map(({ id }) => id),
    ];
  });

/** Waits until the stand-in Codex left `file`. */
const untilLeft = (file: string) => until(file, () => existsSync(file) || undefined);

for (const way of ["chatgpt", "apiKey", "signOut"] as const)
  void test(
    `the main process takes back each yes still on its way to the disk (${way})`,
    LIMIT,
    async () => {
      // Both accounts are on one sign-in, so either page would show the next person's email.
      const { app } = await setupShared();
      const { page } = app;
      try {
        // The page's own withdrawal is left out, as the main process may not lean on it.
        const { changed, first } = await page.evaluate(
          async ([account, how]) => {
            const { applycalm } = window;
            const yes = [null, account].map((id) =>
              applycalm.showCodexDetails({ account: id, show: true }),
            );
            const change = {
              chatgpt: () => applycalm.signInCodex(account),
              apiKey: () => applycalm.signInCodexKey(account, "made-up-key-0001"),
              signOut: () => applycalm.signOutCodex(account),
            };
            const [own, , made] = await Promise.allSettled([...yes, change[how]()]);
            return {
              changed: made?.status === "fulfilled" && "kind" in made.value && made.value.kind,
              first: own?.status,
            };
          },
          [WORK, way] as const,
        );
        // The stand-in takes no ChatGPT sign-in, and the yes goes as one starts.
        const ends = { chatgpt: "failed", apiKey: "signedIn", signOut: "signedOut" };
        assert.deepEqual([changed, first], [ends[way], "fulfilled"]);
        assert.deepEqual(await saidYes(page), []);
      } finally {
        await app.close();
      }
    },
  );

void test("no yes is taken while a sign-in runs", LIMIT, async () => {
  const { app, work } = await setup("en", "light");
  const { page } = app;
  try {
    writeFileSync(join(work, "before-save"), "");
    const signIn = page.evaluate(
      async (account) => (await window.applycalm.signInCodexKey(account, "made-up-key-0001")).kind,
      WORK,
    );
    // Both are watched, so a sign-in that fails once the app closes is no error of its own.
    await Promise.race([untilLeft(join(work, "saving")), signIn]);
    assert.ok(existsSync(join(work, "saving")));
    // Codex has the new sign-in in hand, so a yes now would be to an account no one has seen.
    const during = await page.evaluate(
      (account) =>
        window.applycalm.showCodexDetails({ account, show: true }).then(
          () => "kept",
          () => "refused",
        ),
      WORK,
    );
    assert.equal(during, "refused");
    rmSync(join(work, "before-save"));
    assert.equal(await signIn, "signedIn");
    assert.deepEqual(await saidYes(page), []);
  } finally {
    await app.close();
  }
});

void test("a check that runs as the person hides the details brings none", LIMIT, async () => {
  const { app, work } = await setup("en", "light");
  const { page } = app;
  const show = (yes: boolean) =>
    page.evaluate(
      async ([account, to]) => {
        await window.applycalm.showCodexDetails({ account, show: to });
      },
      [WORK, yes] as const,
    );
  try {
    await show(true);
    writeFileSync(join(work, "before-read"), "");
    rmSync(join(work, "reading"), { force: true });
    const check = page.evaluate((account) => window.applycalm.getCodexOverview(account), WORK);
    await Promise.race([untilLeft(join(work, "reading")), check]);
    assert.ok(existsSync(join(work, "reading")));
    await show(false);
    rmSync(join(work, "before-read"));
    const { state, accountKind, details: brought } = await check;
    assert.deepEqual([state, accountKind, brought], ["ready", "chatgpt", undefined]);
  } finally {
    await app.close();
  }
});

void test(
  "hidden details are gone from each page on that sign-in, also as it shows them again",
  LIMIT,
  async () => {
    const { app, home, say } = await setupShared();
    const { page } = app;
    const email = details(page).getByText(EMAIL, { exact: true });
    try {
      for (const account of [undefined, WORK]) {
        await open(page, account);
        await press(page, say, "settings.providers.detailsShow");
        await shown(email);
      }
      await press(page, say, "settings.providers.detailsHide");
      for (const account of [WORK, undefined]) {
        await open(page, account);
        await shown(details(page).getByText(say("settings.providers.detailsAsk")));
        // The new check waits, so whatever shows meanwhile is what the page still held.
        writeFileSync(join(home, "before-read"), "");
        rmSync(join(home, "reading"), { force: true });
        await press(page, say, "settings.providers.detailsShow");
        await untilLeft(join(home, "reading"));
        await shown(details(page).getByText(say("settings.providers.checking")));
        assert.equal(await email.count(), 0);
        rmSync(join(home, "before-read"));
        await shown(email);
      }
    } finally {
      await app.close();
    }
  },
);

const dotOf = (part: Locator) => part.locator("[data-colour]");

for (const [language, appearance] of [
  ["en", "light"],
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
        // By its own name, as a model's row also draws the name of its account.
        const row = (account: string) => menu.getByRole("option", { name: account });
        assert.equal(await dotOf(row("Work")).count(), 1);
        assert.equal(await dotOf(row("Side")).count(), 0);
        await attachmentShot(page, join(shots, `${name}-picker.png`));
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
