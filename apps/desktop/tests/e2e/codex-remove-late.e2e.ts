// Remove on a Codex account's page while Settings looks again whose folder holds the default one, as
// the main process answers late. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { CHANNELS } from "../../src/shared/bridge.ts";
import { TOOL_CHANNELS } from "../../src/shared/tool-calls.ts";
import { freshFolder, LIMIT, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { givesAnswer, holdsAnswer } from "./hold-steps.ts";
import { messagesOf } from "./messages.ts";
import { goTo } from "./sign-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();

const say = messagesOf("en");
const shots = join(import.meta.dirname, "../../dist/e2e/codex-remove-late");
const HOLDER = CHANNELS.getCodexDefaultHolder;
const WORK = { id: "codex-00000000-0000-4000-8000-000000000001", name: "Work" };
const HOME = { id: "codex-00000000-0000-4000-8000-000000000002", name: "Home" };

/** The app with these accounts, each in a folder ApplyCalm made. */
async function appWith(
  name: string,
  accounts: readonly (typeof WORK)[],
  language: "ar" | "en" = "en",
) {
  const data = freshFolder(name);
  for (const { id } of accounts)
    mkdirSync(join(data, "codex-accounts", id, "home"), { recursive: true, mode: 0o700 });
  const app = await startApp(
    data,
    {
      language,
      appearance: "light",
      codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
      codexAccounts: accounts,
    },
    {
      CODEX_HOME: freshFolder(`${name}-default`),
      main: join(import.meta.dirname, "limit-main.ts"),
    },
  );
  return { app, data, page: app.page };
}

const rowOf = (page: Page) => page.locator("[data-part=account-remove]");
const removeOn = (page: Page) => rowOf(page).getByRole("button");
const helpOn = (page: Page, key: "removeHelp" | "removeHelpDefault") =>
  shown(rowOf(page).getByText(say(`settings.providers.${key}`), { exact: true }), {
    timeout: STEP_MS,
  });

/** Names another program for the person's own Codex, which Settings then checks everything for. */
async function namesTool(page: Page) {
  await goTo(page, "#settings/codex");
  const path = page.getByRole("textbox", {
    name: say("settings.providers.pathLabel"),
    exact: true,
  });
  await path.fill("/nonexistent/made-up/codex");
  await path.press("Enter");
}

/** Whether one account is gone and the other program is kept, or undefined until then. */
const bothKept = (page: Page) =>
  page.evaluate(async () => {
    const { settings } = await window.applycalm.getSettings();
    const named = JSON.stringify(settings).includes("made-up");
    return (named && settings.codexAccounts?.length === 1) || undefined;
  });

void test(
  "Remove waits while Settings looks again whose folder is the default one",
  LIMIT,
  async () => {
    const { app, data, page } = await appWith("remove-looks-again", [WORK]);
    try {
      await goTo(page, `#settings/codex/${WORK.id}`);
      await helpOn(page, "removeHelp");
      assert.equal(await removeOn(page).isEnabled(), true);
      // The account holds the default folder by the time Settings looks again.
      await holdsAnswer(page, data, HOLDER, WORK.id);
      await page
        .getByRole("button", { name: say("settings.providers.refresh"), exact: true })
        .first()
        .click();
      // No answer comes before the test gives it, so Remove stays off until then.
      await shown(rowOf(page).locator("button:disabled"), { timeout: STEP_MS });
      await givesAnswer(page, HOLDER);
      await helpOn(page, "removeHelpDefault");
      await removeOn(page).click();
      await shown(
        page.getByRole("alertdialog").getByText(say("settings.providers.removeMadeDefault")),
      );
    } finally {
      await app.close();
    }
  },
);

void test(
  "Remove's question that Settings took back for a new look does not come up by itself",
  LIMIT,
  async () => {
    const { app, data, page } = await appWith("remove-asks-anew", [WORK]);
    const asks = page.getByRole("alertdialog");
    try {
      await holdsAnswer(page, data, TOOL_CHANNELS.change);
      await namesTool(page);
      await goTo(page, `#settings/codex/${WORK.id}`);
      await helpOn(page, "removeHelp");
      await removeOn(page).click();
      await shown(asks);
      await holdsAnswer(page, data, HOLDER, WORK.id);
      await givesAnswer(page, TOOL_CHANNELS.change);
      await shown(asks, { state: "hidden", timeout: STEP_MS });
      await givesAnswer(page, HOLDER);
      await helpOn(page, "removeHelpDefault");
      assert.equal(await asks.count(), 0, "the question waits for a press on Remove");
    } finally {
      await app.close();
    }
  },
);

void test(
  "an account left after a removal can go too once a change that waited behind it is kept",
  LIMIT,
  async () => {
    const { app, data, page } = await appWith("remove-behind", [WORK, HOME]);
    try {
      await goTo(page, `#settings/codex/${WORK.id}`);
      await helpOn(page, "removeHelp");
      await holdsAnswer(page, data, CHANNELS.removeCodexAccount);
      await holdsAnswer(page, data, TOOL_CHANNELS.change);
      await removeOn(page).click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: say("remove.confirm"), exact: true })
        .click();
      await namesTool(page);
      await givesAnswer(page, CHANNELS.removeCodexAccount);
      await goTo(page, `#settings/codex/${HOME.id}`);
      // Settings looks for the account that is left, and again once the other change is kept.
      await shown(rowOf(page).locator("button:enabled"), { timeout: STEP_MS });
      await holdsAnswer(page, data, HOLDER);
      await givesAnswer(page, TOOL_CHANNELS.change);
      await shown(rowOf(page).locator("button:disabled"), { timeout: STEP_MS });
      await givesAnswer(page, HOLDER);
      await shown(rowOf(page).locator("button:enabled"), { timeout: STEP_MS });
      await until("both changes", () => bothKept(page));
    } finally {
      await app.close();
    }
  },
);

for (const language of ["en", "ar"] as const) {
  const says = messagesOf(language);
  void test(
    `Remove confirmed while another change is saved takes no more than it said (${language})`,
    LIMIT,
    async () => {
      const { app, data, page } = await appWith(`remove-early-${language}`, [WORK], language);
      const home = join(data, "codex-accounts", WORK.id, "home");
      const alert = rowOf(page).getByRole("alert");
      const confirms = async (warning: string) => {
        await removeOn(page).click();
        const asks = page.getByRole("alertdialog");
        await shown(asks.getByText(warning, { exact: true }));
        await asks.getByRole("button", { name: says("remove.confirm"), exact: true }).click();
      };
      try {
        await goTo(page, `#settings/codex/${WORK.id}`);
        await shown(rowOf(page).locator("button:enabled"), { timeout: STEP_MS });
        // The default folder becomes the account's own, which the page does not hear yet.
        await holdsAnswer(page, data, TOOL_CHANNELS.change);
        await goTo(page, "#settings/codex");
        const folder = page.getByRole("textbox", { name: says("settings.providers.homeRow") });
        await folder.fill(home);
        await folder.press("Enter");
        await goTo(page, `#settings/codex/${WORK.id}`);
        await confirms(says("settings.providers.removeMade"));
        await givesAnswer(page, TOOL_CHANNELS.change);
        await shown(alert, { timeout: STEP_MS });
        assert.equal(await alert.innerText(), says("settings.providers.removeChanged"));
        assert.equal(existsSync(home), true, "the folder the person did not read of stays");
        await shown(rowOf(page).locator("button:enabled"), { timeout: STEP_MS });
        await page.screenshot({ path: join(shots, `changed-${language}.png`) });
        // Once they read what goes too, it does.
        await confirms(says("settings.providers.removeMadeDefault"));
        await shown(rowOf(page), { state: "hidden", timeout: STEP_MS });
        assert.equal(existsSync(home), false);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
