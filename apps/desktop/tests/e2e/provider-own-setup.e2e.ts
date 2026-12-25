// What the person sets for a provider's own tool in Settings: its path, folder, launch arguments
// and variables, on stand-in tools.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { exportWorkspace } from "../../src/main/workspace-export.ts";
import {
  freshFolder,
  LIMIT,
  openScreen,
  openSettings,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { COMMANDS, type Computer, computer, type HeldTool, open, until } from "./held-tools.ts";
import { messagesOf, type Say } from "./messages.ts";
import { detailOf, headingOf, plant } from "./provider-steps.ts";

after(watchFront());
const say = messagesOf("en");
const look = { language: "en", appearance: "light" } as const;
const KEY = "made-up-key-value";

async function pageOf(page: Page, id: HeldTool | "codex") {
  await page.evaluate((shownId) => {
    location.hash = `settings/${shownId}`;
  }, id);
  await shown(headingOf(page, say, id));
  return detailOf(page);
}

const field = (page: Page, label: string) =>
  detailOf(page).getByRole("textbox", { name: label, exact: true });
const valueOf = (page: Page, number: number, words: Say = say) =>
  detailOf(page).getByLabel(
    words("settings.providers.own.variableValue", { number: String(number) }),
  );
const nameOf = (page: Page, number: number) =>
  field(page, say("settings.providers.own.variableName", { number: String(number) }));
const press = (page: Page, name: string) =>
  detailOf(page).getByRole("button", { name, exact: true });

const readSettings = ({ folder }: Computer): string =>
  readFileSync(join(folder, "settings.json"), "utf8");
const saved = (made: Computer, words: string) =>
  until(`${words} saved`, () => readSettings(made).includes(words));

async function addVariable(page: Page, number: number, name: string, value: string) {
  await press(page, say("settings.providers.own.addVariable")).click();
  await nameOf(page, number).fill(name);
  await valueOf(page, number).fill(value);
  await valueOf(page, number).press("Enter");
}

void test("each tool runs from the path the person sets for it", LIMIT, async () => {
  const made = computer("own-path");
  const app = await open(made, look);
  const { page } = app;
  try {
    for (const id of ["claude", "antigravity", "grok", "kiro", "pi", "opencode"] as const) {
      const detail = await pageOf(page, id);
      const path = join(made.real, COMMANDS[id]);
      const own = field(page, say("settings.providers.pathLabel"));
      await own.fill(path);
      await own.press("Enter");
      const place = detail.locator("[data-part=location]");
      await shown(place.getByText(path, { exact: true }));
      await own.fill("");
      await own.press("Enter");
      await shown(place.getByText(join(made.bin, COMMANDS[id]), { exact: true }));
    }
    // A path where nothing is says so under the field and in the status, and offers no install.
    const detail = await pageOf(page, "claude");
    const own = field(page, say("settings.providers.pathLabel"));
    await own.fill("/nonexistent/made-up/claude");
    await own.blur();
    await shown(detail.getByText(say("settings.providers.own.noFile")));
    const name = say("settings.providers.names.claude");
    await shown(detail.getByText(say("settings.providers.state.pathMissing", { name })));
    assert.equal(await press(page, say("settings.providers.install")).count(), 0);
  } finally {
    await app.close();
  }
});

/** A Claude Code that notes the folder and the key it starts with. */
function notingClaude({ folder, real }: Computer) {
  const notes = join(folder, "noted");
  const program = join(folder, "noting-claude");
  plant(program, `echo "$CLAUDE_CONFIG_DIR $SAMPLE_KEY" >> "${notes}"\nexec "${real}/claude" "$@"`);
  return { program, noted: () => (existsSync(notes) ? readFileSync(notes, "utf8") : "") };
}

/** The value is readable in no file, and an export of the workspace holds none of the settings. */
async function standsNowhere({ folder }: Computer) {
  for (const file of readdirSync(folder, { recursive: true, encoding: "utf8" }))
    if (/\.(?:json|jsonl|log|txt|db)$/.test(file) && !file.startsWith("noted"))
      assert.ok(!readFileSync(join(folder, file), "latin1").includes(KEY), file);
  // The export of the person's workspace leaves the providers' settings out.
  const copies = freshFolder("own-values-export");
  const copy = await exportWorkspace(join(folder, "workspace"), copies);
  assert.deepEqual(
    readdirSync(copy, { recursive: true, encoding: "utf8" }).filter((file) =>
      /settings\.json|secret/.test(file),
    ),
    [],
  );
}

void test(
  "a folder and a locked value reach the tool, and the value stands in no file and on no page",
  LIMIT,
  async () => {
    const made = computer("own-values");
    const { program, noted } = notingClaude(made);
    const home = join(made.folder, "claude-home");
    mkdirSync(home);
    const first = await open(made, look);
    try {
      const { page } = first;
      await openSettings(page, "providers");
      await pageOf(page, "claude");
      const own = field(page, say("settings.providers.pathLabel"));
      await own.fill(program);
      await own.press("Enter");
      const variable = "CLAUDE_CONFIG_DIR";
      const folder = field(page, say("settings.providers.own.homeRow", { variable }));
      await folder.fill(home);
      await folder.press("Enter");
      await addVariable(page, 1, "SAMPLE_KEY", KEY);
      await until("the tool starts with both", () => noted().includes(`${home} ${KEY}`));
      await addVariable(page, 2, "SAMPLE_URL", "https://ai.example.com");
      // A locked value is a password field, and the other one shows once it is unlocked.
      const locked = say("settings.providers.own.locked", { name: "SAMPLE_URL" });
      await press(page, locked).click();
      await saved(made, "https://ai.example.com");
      assert.equal(await valueOf(page, 1).getAttribute("type"), "password");
      assert.equal(await valueOf(page, 2).getAttribute("type"), "text");
    } finally {
      await first.close();
    }
    await standsNowhere(made);
    const app = await open(made, { ...look, ...JSON.parse(readSettings(made)) });
    const { page } = app;
    try {
      await pageOf(page, "claude");
      await shown(
        valueOf(page, 1).and(
          page.getByPlaceholder(say("settings.providers.own.valueKept"), { exact: true }),
        ),
      );
      assert.equal(await valueOf(page, 1).inputValue(), "");
      assert.equal(await nameOf(page, 1).isDisabled(), true);
      assert.equal(await valueOf(page, 2).inputValue(), "https://ai.example.com");
      await until("the saved value reaches the tool", () => noted().endsWith(`${home} ${KEY}\n`));
      await press(
        page,
        say("settings.providers.own.removeVariable", { name: "SAMPLE_KEY" }),
      ).click();
      await until("the key is gone", () => !readSettings(made).includes("SAMPLE_KEY"));
      // The settings go first, so none of them ever names a value that is gone.
      const secrets = () => readFileSync(join(made.folder, "provider-secrets.json"), "utf8");
      await until("its value is gone", () => !secrets().includes("SAMPLE_KEY"));
    } finally {
      await app.close();
    }
  },
);

void test("a field says why it can't be kept, and keeps what was typed", LIMIT, async () => {
  const made = computer("own-faults");
  writeFileSync(join(made.folder, "no-encryption"), "");
  const app = await open(made, look);
  const { page } = app;
  try {
    const detail = await pageOf(page, "grok");
    const args = field(page, say("settings.providers.own.argsRow"));
    await args.fill('--rules "never closed');
    await args.press("Enter");
    await shown(detail.getByText(say("settings.providers.own.openQuote")));
    assert.equal(await args.inputValue(), '--rules "never closed');
    await args.fill('--rules "closed"');
    await args.press("Enter");
    await saved(made, "--rules");
    // A name that is no variable holds every row back.
    await addVariable(page, 1, "1-SAMPLE", KEY);
    await shown(detail.getByText(say("settings.providers.own.nameIssue")));
    await nameOf(page, 1).fill("SAMPLE_KEY");
    await nameOf(page, 1).press("Enter");
    // This computer encrypts nothing, so the locked value is not kept until it is unlocked.
    await shown(detail.getByText(say("settings.providers.own.notStored")));
    await shown(detail.getByText(say("settings.providers.own.noEncryption")));
    assert.ok(!readSettings(made).includes("SAMPLE_KEY"));
    await press(page, say("settings.providers.own.locked", { name: "SAMPLE_KEY" })).click();
    await saved(made, KEY);
    await shown(detail.getByText(say("settings.providers.own.notStored")), { state: "hidden" });
  } finally {
    await app.close();
  }
});

void test("Reset takes every field of the person's own Codex away", LIMIT, async () => {
  const made = computer("own-reset");
  const app = await open(made, look);
  const { page } = app;
  try {
    const detail = await pageOf(page, "codex");
    const args = field(page, say("settings.providers.own.argsRow"));
    await args.fill("-c hide_agent_reasoning=true");
    await args.press("Enter");
    await saved(made, "hide_agent_reasoning");
    await addVariable(page, 1, "SAMPLE_KEY", KEY);
    await saved(made, "SAMPLE_KEY");
    await press(page, say("settings.providers.resetCodex")).click();
    const asks = page.getByRole("alertdialog");
    await asks.getByRole("button", { name: say("settings.providers.resetCodexConfirm") }).click();
    await until("both are gone", () => !/tools|codexPath/.test(readSettings(made)));
    await shown(detail.locator("[data-part=variable]"), { state: "hidden" });
    assert.equal(await args.inputValue(), "");
  } finally {
    await app.close();
  }
});

// Pictures of the fields in each language and look, at the usual and the smallest size.
const shots = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "e2e", "own-setup");

for (const language of ["en", "ar"] as const)
  for (const appearance of ["light", "dark"] as const)
    void test(
      `the fields pass the design review in ${language}, ${appearance}`,
      LIMIT,
      async () => {
        mkdirSync(shots, { recursive: true });
        const words = messagesOf(language);
        const app = await startApp(freshFolder(`own-${language}-${appearance}`), {
          language,
          appearance,
        });
        const { page } = app;
        try {
          for (const size of [
            { width: 1280, height: 800 },
            { width: 960, height: 640 },
          ])
            for (const screen of ["claude/own", "claude/own-faults", "codex/own"]) {
              await setPageSize(page, size);
              await openScreen(page, `settings/${screen}`);
              const name = `${language}-${appearance}-${screen.replace("/", "-")}-${size.width}`;
              const path = detailOf(page).getByLabel(words("settings.providers.pathLabel"));
              await path.scrollIntoViewIfNeeded();
              await shown(path);
              await page.screenshot({ path: join(shots, `${name}.png`) });
              const last = detailOf(page).locator("[data-part=tool-own]");
              await last.scrollIntoViewIfNeeded();
              await shown(last);
              await page.screenshot({ path: join(shots, `${name}-end.png`) });
            }
        } finally {
          await app.close();
        }
      },
    );
