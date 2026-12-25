// What the person sets for a provider's own tool in Settings: its path, folder, launch arguments
// and variables, on stand-in tools.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
import {
  addVariable,
  field,
  KEY,
  leaveRow,
  look,
  nameOf,
  pageOf,
  press,
  readSettings,
  saved,
  savedValue,
  say,
  valueOf,
  variable,
} from "./own-setup-steps.ts";
import { detailOf, plant } from "./provider-steps.ts";

after(watchFront());
/** What each stand-in's status row says once the tool answers. */
const foundWords = (id: HeldTool) => {
  if (id === "pi") return say("settings.providers.pi.available");
  if (id === "opencode") return say("settings.providers.openCode.available");
  const name = {
    claude: say("settings.providers.names.claude"),
    antigravity: say("settings.providers.names.antigravity"),
    grok: say("settings.providers.names.grok"),
    kiro: say("settings.providers.names.kiro"),
  }[id];
  return say("settings.providers.cli.available", { name });
};

const unreadableWords = (id: "codex" | "pi") =>
  say("settings.providers.state.valueUnreadable", {
    name: id === "pi" ? say("settings.providers.names.pi") : say("settings.providers.names.codex"),
  });

/** Adds a variable with its lock open, whose value the page then shows. */
async function addOpen(page: Page, number: number, name: string, value: string) {
  await press(page, say("settings.providers.own.addVariable")).click();
  await nameOf(page, number).fill(name);
  await nameOf(page, number).press("Enter");
  const lock = press(page, say("settings.providers.own.lock", { name }));
  assert.equal(await lock.getAttribute("aria-pressed"), "true");
  await lock.click();
  await shown(lock.and(page.locator("[aria-pressed=false]")));
  await valueOf(page, number).fill(value);
  await valueOf(page, number).press("Enter");
}

/** Another copy of a stand-in, which alone notes that it ran. */
function notingCopy({ folder, real }: Computer, id: HeldTool) {
  const [notes, program] = [join(folder, `${id}-ran`), join(folder, "copies", COMMANDS[id])];
  plant(program, `echo ran >> "${notes}"\nexec "${real}/${COMMANDS[id]}" "$@"`);
  return { program, ran: () => existsSync(notes) };
}

void test("each tool runs from the path the person sets for it", LIMIT, async () => {
  const made = computer("own-path");
  // No model is picked, so each status says only that the tool is there.
  const app = await open(made, look, {});
  const { page } = app;
  try {
    for (const id of ["claude", "antigravity", "grok", "kiro", "pi", "opencode"] as const) {
      const detail = await pageOf(page, id);
      const { program, ran } = notingCopy(made, id);
      const own = field(page, say("settings.providers.pathLabel"));
      await own.fill(program);
      await own.press("Enter");
      await until(`the ${id} at the typed path runs`, ran);
      const place = detail.locator("[data-part=location]");
      // The path stands in its field alone, and the tool there answers.
      await shown(place.getByText(join(made.bin, COMMANDS[id]), { exact: true }), {
        state: "hidden",
      });
      await shown(detail.locator("[data-part=status]").getByText(foundWords(id)));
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
    assert.equal(await press(page, say("settings.providers.openGuide")).count(), 0);
  } finally {
    await app.close();
  }
});

/** A Claude Code that notes the folder and the key it starts with. */
function notingClaude({ folder, real }: Computer) {
  const notes = join(folder, "noted");
  const program = join(folder, "noting-claude");
  plant(program, `echo "$CLAUDE_CONFIG_DIR $SAMPLE_KEY" >> "${notes}"\nexec "${real}/claude" "$@"`);
  return {
    program,
    noted: () => (existsSync(notes) ? readFileSync(notes, "utf8") : ""),
    forget: () => rmSync(notes),
  };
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

/** Takes the locked key away after a question, and the address, which the page shows, with none. */
async function removeBoth(page: Page, made: Computer) {
  const remove = (name: string) =>
    press(page, say("settings.providers.own.removeVariable", { name })).click();
  const asks = page.getByRole("alertdialog");
  await remove("SAMPLE_KEY");
  await shown(asks.getByText(say("settings.providers.own.removeLocked")));
  await asks.getByRole("button", { name: say("remove.cancel") }).click();
  await shown(asks, { state: "hidden" });
  assert.ok(readSettings(made).includes("SAMPLE_KEY"));
  await remove("SAMPLE_KEY");
  await asks.getByRole("button", { name: say("remove.confirm") }).click();
  await until("the key is gone", () => !readSettings(made).includes("SAMPLE_KEY"));
  // The settings go first, so none of them ever names a value that is gone.
  const secrets = () => readFileSync(join(made.folder, "provider-secrets.json"), "utf8");
  await until("its value is gone", () => !secrets().includes("SAMPLE_KEY"));
  await remove("SAMPLE_URL");
  await until("the address is gone", () => !readSettings(made).includes("SAMPLE_URL"));
}

void test(
  "a folder and a locked value reach the tool, and the value stands in no file and on no page",
  LIMIT,
  async () => {
    const made = computer("own-values");
    const { program, noted, forget } = notingClaude(made);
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
      const folder = field(page, say("settings.providers.homeRow"));
      await folder.fill(home);
      await folder.press("Enter");
      await addVariable(page, 1, "SAMPLE_KEY", KEY);
      await until("the tool starts with both", () => noted().includes(`${home} ${KEY}`));
      // Saved, the locked value leaves the page with the focus, and its lock opens nothing then.
      const lock = say("settings.providers.own.lock", { name: "SAMPLE_KEY" });
      assert.equal(await press(page, lock).getAttribute("aria-disabled"), "false");
      await leaveRow(page);
      await shown(savedValue(page, 1));
      assert.equal(await press(page, lock).getAttribute("aria-disabled"), "true");
      assert.equal(await valueOf(page, 1).getAttribute("type"), "password");
      await addOpen(page, 2, "SAMPLE_URL", "https://ai.example.com");
      await saved(made, "https://ai.example.com");
      const address = field(page, say("settings.providers.own.valueOf", { name: "SAMPLE_URL" }));
      assert.equal(await address.inputValue(), "https://ai.example.com");
      assert.equal(await valueOf(page, 2).getAttribute("type"), "text");
    } finally {
      await first.close();
    }
    await standsNowhere(made);
    // Only a start after the reopening can write into the notes now.
    forget();
    const app = await open(made, { ...look, ...JSON.parse(readSettings(made)) });
    const { page } = app;
    try {
      await pageOf(page, "claude");
      await shown(savedValue(page, 1));
      assert.equal(await nameOf(page, 1).isEditable(), false);
      assert.equal(await valueOf(page, 2).inputValue(), "https://ai.example.com");
      await until("the saved value reaches the tool", () => noted().includes(`${home} ${KEY}\n`));
      await removeBoth(page, made);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a locked value that can't be read again says so, and the last answer about the tool goes",
  LIMIT,
  async () => {
    const made = computer("own-unreadable");
    const name = "OPENAI_API_KEY";
    const last = () => readFileSync(join(made.folder, "provider-status.json"), "utf8");
    const first = await open(made, look);
    try {
      const { page } = first;
      await openSettings(page, "providers");
      for (const id of ["codex", "pi"] as const) {
        await pageOf(page, id);
        await addVariable(page, 1, name, KEY);
        await leaveRow(page);
        await shown(savedValue(page, 1));
      }
      await until("Pi's models are kept", () => last().includes('"kind":"pi"'));
      await until("Codex's models are kept", () => last().includes('"state":"ready"'));
    } finally {
      await first.close();
    }
    writeFileSync(join(made.folder, "no-encryption"), "");
    // An added account starts with the same variables, and its page has no fields for them.
    const work = {
      id: "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d",
      name: "Work",
      home: made.home,
    };
    const kept = { ...look, ...JSON.parse(readSettings(made)), codexAccounts: [work] };
    const app = await open(made, kept);
    const { page } = app;
    try {
      await page.evaluate((id) => {
        location.hash = `settings/codex/${id}`;
      }, work.id);
      const account = say("settings.providers.state.accountValueUnreadable");
      await shown(detailOf(page).locator("[data-part=status]").getByText(account));
      for (const id of ["codex", "pi"] as const) {
        const detail = await pageOf(page, id);
        await shown(detail.locator("[data-part=status]").getByText(unreadableWords(id)));
        await shown(variable(page, 1).getByText(say("settings.providers.own.unreadable")));
      }
      await until("Pi's models went", () => !last().includes('"kind":"pi"'));
      assert.ok(!last().includes('"state":"ready"'));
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
    // A name that is no variable holds back its own row alone.
    await addVariable(page, 1, "1-SAMPLE", KEY);
    await shown(detail.getByText(say("settings.providers.own.nameIssue")));
    await addOpen(page, 2, "SAMPLE_URL", "https://ai.example.com");
    await saved(made, "https://ai.example.com");
    await nameOf(page, 1).fill("SAMPLE_KEY");
    await nameOf(page, 1).press("Enter");
    // This computer encrypts nothing, so the locked value is not kept until it is unlocked.
    await shown(variable(page, 1).getByText(say("settings.providers.own.notStored")));
    await shown(detail.getByText(say("settings.providers.own.noEncryption")));
    assert.ok(!readSettings(made).includes("SAMPLE_KEY"));
    await press(page, say("settings.providers.own.lock", { name: "SAMPLE_KEY" })).click();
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

const addRow = (page: Page, words: Say) =>
  press(page, words("settings.providers.own.addVariable")).click();

/** A locked value typed where nothing can encrypt it, under one whose saved value is unreadable. */
async function typeLocked(page: Page, words: Say) {
  await addRow(page, words);
  await variable(page, 3).locator("input").first().fill("SAMPLE_TOKEN");
  await valueOf(page, 3).fill(KEY);
  await valueOf(page, 3).press("Enter");
  await shown(variable(page, 3).getByText(words("settings.providers.own.notStored")));
}

/** Each page the pictures show, and what is done on it before its second picture. */
const SCREENS: readonly (readonly [string, ((page: Page, words: Say) => Promise<void>)?])[] = [
  ["claude/own"],
  ["claude/own-empty", addRow],
  ["claude/own-faults", typeLocked],
  ["codex/own"],
];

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
            for (const [screen, act] of SCREENS) {
              await setPageSize(page, size);
              await openScreen(page, `settings/${screen}`);
              const name = `${language}-${appearance}-${screen.replace("/", "-")}-${size.width}`;
              const path = detailOf(page).getByLabel(words("settings.providers.pathLabel"));
              await path.scrollIntoViewIfNeeded();
              await shown(path);
              await page.screenshot({ path: join(shots, `${name}.png`) });
              await act?.(page, words);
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
