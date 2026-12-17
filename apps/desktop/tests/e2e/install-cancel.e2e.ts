// Settings' Cancel installation, as T3 Code's: it takes Install's place while the vendor's script
// runs and says the install was cancelled, in English and Arabic. The main tests see the script end.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts install-cancel
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, providerRootOf, shown, STEP_MS, startApp, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();

// A picture of the running install and of its end, in each language, for the owner.
const here = dirname(fileURLToPath(import.meta.url));
const shots = join(here, "..", "..", "dist", "e2e", "install-cancel");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

/** A made-up curl, whose `body` stands in for the vendor's install script. */
function plantCurl(folder: string, body: string): void {
  const path = join(providerRootOf(folder), "bin", "curl");
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `#!/bin/sh\n${body}`);
  chmodSync(path, 0o755);
}

// A script that never ends by itself, so only the Cancel ends it.
const ENDLESS = "while :; do sleep 0.05; done\n";

/** A script that puts the tool `name` in place whole, running `body`, then goes on for ever. */
const plantsTool = (name: string, body: string) =>
  [
    'mkdir -p "$HOME/.local/bin"',
    `printf "#!/bin/sh\\n${body}\\n" > "$HOME/.local/bin/${name}.part"`,
    `chmod 755 "$HOME/.local/bin/${name}.part"`,
    `mv "$HOME/.local/bin/${name}.part" "$HOME/.local/bin/${name}"`,
    ENDLESS,
  ].join("\n");

// A check that finds a claude that answers, and one that finds a codex that does not.
const CHECKED = [
  { id: "claude", body: "echo 2.1.0", status: "settings.providers.status.found" },
  { id: "codex", body: "exit 1", status: "settings.providers.status.error" },
] as const;

/** Resolves once the made-up script has put `path` in place, with no fixed wait. */
async function planted(path: string): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  while (!existsSync(path)) {
    if (Date.now() > deadline) throw new Error("The made-up script put nothing in place");
    await setImmediate();
  }
}

const statusOf = (page: Page) => page.locator("[data-part=provider-detail] [data-part=status]");

const buttonOf = (page: Page, name: string) =>
  statusOf(page).getByRole("button", { name, exact: true });

async function cancelIn(page: Page, say: Say, language: "en" | "ar"): Promise<void> {
  const install = buttonOf(page, say("settings.providers.install"));
  const cancel = buttonOf(page, say("settings.providers.cancelInstall"));
  await page.goto("applycalm://app/index.html#settings/claude");
  await install.click();
  await shown(cancel);
  assert.equal(await install.count(), 0);
  // Away from the button the press left the pointer on, so the picture shows it at rest.
  await page.mouse.move(0, 0);
  await page.screenshot({ path: join(shots, `${language}-installing.png`) });
  await cancel.click();
  // A cancel the person asked for is no failure, so it is said as a status, as a cancelled sign-in is.
  const said = say("settings.providers.installCancelled");
  await shown(statusOf(page).getByRole("status").getByText(said));
  await shown(install);
  assert.equal(await cancel.count(), 0);
  assert.equal(await statusOf(page).getByRole("alert").count(), 0);
  await page.screenshot({ path: join(shots, `${language}-cancelled.png`) });
}

for (const language of ["en", "ar"] as const) {
  void test(
    `Cancel installation takes Install's place and says so, in ${language}`,
    LIMIT,
    async () => {
      const folder = freshFolder(`install-cancel-${language}`);
      plantCurl(folder, ENDLESS);
      const app = await startApp(folder, { language, appearance: "light" });
      try {
        await cancelIn(app.page, messagesOf(language), language);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the first Cancel on retry replaces the previous failure", LIMIT, async () => {
  const folder = freshFolder("install-retry");
  plantCurl(folder, "exit 1\n");
  const say = messagesOf("en");
  const app = await startApp(folder, { language: "en", appearance: "light" });
  try {
    const { page } = app;
    await page.goto("applycalm://app/index.html#settings/claude");
    const install = buttonOf(page, say("settings.providers.install"));
    await install.click();
    await shown(
      statusOf(page).getByRole("alert").getByText(say("settings.providers.installFailed")),
    );
    await shown(install);
    plantCurl(folder, ENDLESS);
    const cancel = say("settings.providers.cancelInstall");
    // A later read could miss the old alert alongside the new Cancel button.
    const first = await install.evaluate((button, label) => {
      const row = button.closest("[data-part=status]");
      if (!row || !(button instanceof HTMLButtonElement)) throw new Error("No Install row");
      return new Promise<string | null>((resolve) => {
        const watch = new MutationObserver(() => {
          if (!row.textContent.includes(label)) return;
          watch.disconnect();
          resolve(row.querySelector("[role=status]")?.textContent ?? null);
        });
        watch.observe(row, { subtree: true, childList: true, characterData: true });
        button.click();
      });
    }, cancel);
    const name = say("settings.providers.names.claude");
    assert.equal(first, say("settings.providers.installingHint", { name }));
    await buttonOf(page, cancel).click();
    await shown(statusOf(page).getByText(say("settings.providers.installCancelled")));
  } finally {
    await app.close();
  }
});

async function reopenProviders(page: Page, say: Say): Promise<void> {
  await page.keyboard.press("Escape");
  await shown(page.getByRole("dialog", { name: say("frame.settings") }), { state: "hidden" });
  await page.getByRole("link", { name: say("frame.settings"), exact: true }).click();
  await shown(page.getByRole("list", { name: say("settings.providers.listLabel") }));
}

for (const language of ["en", "ar"] as const) {
  void test(
    `reopening Settings keeps both the running and queued installs in ${language}`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const folder = freshFolder(`install-reopen-${language}`);
      const cue = join(folder, "cue");
      plantCurl(folder, `while [ ! -e ${JSON.stringify(cue)} ]; do sleep 0.05; done\n`);
      const app = await startApp(folder, {
        language,
        appearance: language === "ar" ? "dark" : "light",
      });
      try {
        const { page } = app;
        const install = buttonOf(page, say("settings.providers.install"));
        const cancel = buttonOf(page, say("settings.providers.cancelInstall"));
        const list = page.getByRole("list", { name: say("settings.providers.listLabel") });
        const claude = list.locator('a[href$="settings/claude"]');
        const opencode = list.locator('a[href$="settings/opencode"]');
        await page.goto("applycalm://app/index.html#settings/claude");
        await install.click();
        await shown(cancel);
        await opencode.click();
        await install.click();
        await shown(cancel);
        await reopenProviders(page, say);
        await opencode.click();
        await shown(install.or(cancel));
        assert.equal(await cancel.count(), 1);
        const queued = statusOf(page).getByRole("status");
        await shown(queued.getByText(say("settings.providers.names.opencode")));
        assert.doesNotMatch(await queued.innerText(), language === "en" ? /running/i : /تشغيل/);
        await page.mouse.move(0, 0);
        await page.screenshot({ path: join(shots, `${language}-queued.png`) });
        await cancel.click();
        await shown(statusOf(page).getByText(say("settings.providers.installCancelled")));
        await claude.click();
        await shown(cancel);
        const name = say("settings.providers.names.claude");
        await shown(statusOf(page).getByText(say("settings.providers.installingHint", { name })));
        await page.mouse.move(0, 0);
        await page.screenshot({ path: join(shots, `${language}-reopened.png`) });
        writeFileSync(cue, "");
        await shown(
          statusOf(page).getByRole("alert").getByText(say("settings.providers.installFailed")),
        );
        await reopenProviders(page, say);
        for (const row of [claude, opencode]) {
          await row.click();
          await shown(install);
          assert.equal(await cancel.count(), 0);
        }
      } finally {
        writeFileSync(cue, "");
        await app.close();
      }
    },
  );
}

// A check, by Check again or by another install's end, runs while the script still runs.
for (const { id, body, status } of CHECKED) {
  void test(
    `${id}'s Cancel installation stays through a check that finds the tool`,
    LIMIT,
    async () => {
      const say = messagesOf("en");
      const folder = freshFolder(`install-cancel-checked-${id}`);
      plantCurl(folder, plantsTool(id, body));
      const app = await startApp(folder, { language: "en", appearance: "light" });
      try {
        const { page } = app;
        const cancel = buttonOf(page, say("settings.providers.cancelInstall"));
        await page.goto(`applycalm://app/index.html#settings/${id}`);
        await buttonOf(page, say("settings.providers.install")).click();
        await shown(cancel);
        await planted(join(providerRootOf(folder), "home", ".local", "bin", id));
        await page.getByRole("button", { name: say("settings.providers.refresh") }).click();
        const header = page.locator("[data-part=provider-detail]");
        await shown(header.getByText(say(status), { exact: true }));
        await shown(cancel);
        await cancel.click();
        const said = say("settings.providers.installCancelled");
        await shown(statusOf(page).getByRole("status").getByText(said));
        assert.equal(await cancel.count(), 0);
      } finally {
        await app.close();
      }
    },
  );
}

// The second click of a double click on Install lands on the Cancel that takes its place.
void test(
  "a double click on Install starts the install and does not cancel it",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("install-cancel-double");
    const cue = join(folder, "cue");
    // A script that ends once the test says so, having installed nothing.
    plantCurl(folder, `while [ ! -e ${JSON.stringify(cue)} ]; do sleep 0.05; done\n`);
    const app = await startApp(folder, { language: "en", appearance: "light" });
    try {
      const { page } = app;
      await page.goto("applycalm://app/index.html#settings/claude");
      await buttonOf(page, say("settings.providers.install")).dblclick();
      await shown(buttonOf(page, say("settings.providers.cancelInstall")));
      writeFileSync(cue, "");
      // A cancelled install would say so; one left to end says it did not finish.
      const failed = say("settings.providers.installFailed");
      await shown(statusOf(page).getByRole("alert").getByText(failed));
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
