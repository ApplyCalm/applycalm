// Settings' Providers and the agent picker show what the last checks said at once, after a restart
// too, on stand-in tools of which one never answers.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, realpathSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Schema } from "effect";
import type { Page } from "playwright-core";
import type { ProviderId } from "../../src/shared/providers.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import { plantPi } from "../../../../packages/harness-bridge/tests/pi/installation.ts";
import {
  freshFolder,
  LIMIT,
  providerRootOf,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { send } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { detailOf, plant, rowOf } from "./provider-steps.ts";

after(watchFront());
const shots = join(import.meta.dirname, "../../dist/e2e/providers-instant");
mkdirSync(shots, { recursive: true });
const codexPath = fileURLToPath(new URL("../key-codex.ts", import.meta.url));
const EMAIL = "rana.haddad@example.com";

/** A stand-in that never answers while the file `<name>.stall` lies beside it. */
const STALLS = '[ -e "$0.stall" ] && exec sleep 60\n';

/** A computer with all seven tools, whose Codex is signed in and shows its account's email. */
function computer(name: string) {
  const folder = freshFolder(name);
  const bin = join(providerRootOf(folder), "bin");
  const real = join(bin, "real");
  mkdirSync(real, { recursive: true });
  plantCli(bin, "claude");
  plantCli(bin, "kiro", "kiro-cli");
  plantCli(real, "antigravity", "agy");
  plant(join(bin, "agy"), `${STALLS}exec "$(dirname "$0")/real/agy" "$@"`);
  writeFileSync(join(bin, "grok.version"), "1.0.1");
  plant(join(bin, "grok"), 'echo "grok $(cat "$0.version")"');
  plantPi(bin);
  plant(join(bin, "opencode"), `${STALLS}echo 1.18.4`);
  const home = realpathSync(freshFolder(name + "-home"));
  writeFileSync(join(home, "test-login"), "chatgpt");
  writeFileSync(join(home, "plain-model"), "");
  writeFileSync(join(home, "test-account"), JSON.stringify({ email: EMAIL, planType: "pro" }));
  return { folder, bin, home };
}

type Computer = ReturnType<typeof computer>;

const open = ({ folder, home }: Computer, look: Pick<Settings, "language" | "appearance">) =>
  startApp(
    folder,
    { ...look, codexPath, ownCodex: { showDetails: true }, cliModel: "claude/opus" },
    { CODEX_HOME: home },
  );

const keptIn = ({ folder }: Computer) => readFileSync(join(folder, "provider-status.json"), "utf8");

/** Opens `place` and waits until every check of the visit has answered. */
async function checkedAt(page: Page, say: Say, place: string) {
  await page.goto(`applycalm://app/index.html#settings/${place}`);
  await shown(page.getByText(say("settings.providers.checkedNow")));
}

/**
 * Opens Antigravity's page and notes each thing its rows and its model say, by the provider's id,
 * from their first frame on, and where they stand.
 */
const noteFrames = (page: Page) =>
  page.evaluate(() => {
    const notes: Record<string, string>[] = [];
    Object.assign(window, { frameNotes: notes });
    const look = () => {
      const rows = [
        ...document.querySelectorAll<HTMLAnchorElement>("[data-part=providers] ul li a"),
      ];
      const model = document.querySelector<HTMLElement>("[data-part=cli-model]");
      const parts = [...rows, model];
      const note: Record<string, string> = {
        place: parts.map((part) => part?.getBoundingClientRect().top).join(" "),
        model: model?.innerText ?? "",
      };
      for (const row of rows)
        note[row.href.replace(/^.*\//, "")] = row.innerText.replaceAll("\n", " ");
      if (rows.length > 0 && JSON.stringify(note) !== JSON.stringify(notes.at(-1)))
        notes.push(note);
      requestAnimationFrame(look);
    };
    look();
    location.hash = "settings/antigravity";
  });

const Notes = Schema.Array(Schema.Record(Schema.String, Schema.String));
type Notes = typeof Notes.Type;

const notesOf = async (page: Page) =>
  Schema.decodeUnknownSync(Notes)(
    await page.evaluate((): unknown => Reflect.get(window, "frameNotes")),
  );

/** What one part said, each thing once, in the order it said them. */
const saidBy = (notes: Notes, part: string) =>
  notes.map((note) => note[part]).filter((said, index, all) => said !== all[index - 1]);

/** A row of the list, as its words read. */
const rowWords =
  (say: Say) =>
  (id: ProviderId, version: string, state: "ready" | "found" | "checking" | "error") =>
    [say(`settings.providers.names.${id}`), version, say(`settings.providers.status.${state}`)]
      .filter((word) => word !== "")
      .join(" ");

/** Each row showed what was last known from its first frame and changed once, with its own check. */
function eachChangedByItself(notes: Notes, say: Say) {
  const status = rowWords(say);
  assert.equal(saidBy(notes, "place").length, 1, "nothing moved");
  assert.deepEqual(saidBy(notes, "codex"), [status("codex", "0.174.0", "ready")]);
  assert.deepEqual(saidBy(notes, "claude"), [
    status("claude", "", "checking"),
    status("claude", "2.9.9", "found"),
  ]);
  assert.deepEqual(saidBy(notes, "opencode"), [
    status("opencode", "1.18.4", "found"),
    status("opencode", "", "error"),
  ]);
  assert.deepEqual(saidBy(notes, "grok"), [
    status("grok", "1.0.1", "found"),
    status("grok", "1.0.2", "found"),
  ]);
  for (const [id, version] of [
    ["antigravity", "1.2.3"],
    ["kiro", "1.2.3"],
    ["pi", "1.10.0"],
  ] as const)
    assert.deepEqual(saidBy(notes, id), [status(id, version, "found")]);
  assert.deepEqual(saidBy(notes, "model"), [say("settings.providers.openCode.chooseModel")]);
  // Every other row had its new answer before the tool that never answers was given up.
  const [before, end] = notes.slice(-2);
  assert.deepEqual({ ...before, opencode: "" }, { ...end, opencode: "" });
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  const say = messagesOf(language);

  void test(`the list is there at once after a restart in ${language}`, LIMIT, async () => {
    const made = computer("instant-" + language);
    const first = await open(made, { language, appearance });
    try {
      await checkedAt(first.page, say, "antigravity");
      await shown(detailOf(first.page).locator("[data-part=cli-model]"));
      await first.page.goto("applycalm://app/index.html#settings/codex");
      await shown(detailOf(first.page).getByText(EMAIL));
    } finally {
      await first.close();
    }
    const kept = keptIn(made);
    assert.match(kept, /"kind":"codex"/);
    assert.match(kept, /"provider":"antigravity"/);
    // The email, the plan and the sign-in's id stay out of the file.
    assert.doesNotMatch(kept, /rana|"details"|"plan"|defaultId/);

    // Claude Code is another tool now, Grok Build another version, and OpenCode never answers.
    unlinkSync(join(made.bin, "claude"));
    plant(join(made.bin, "claude"), 'echo "2.9.9 (Claude Code)"');
    writeFileSync(join(made.bin, "grok.version"), "1.0.2");
    writeFileSync(join(made.bin, "opencode.stall"), "");

    const app = await open(made, { language, appearance });
    const { page } = app;
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      await noteFrames(page);
      const row = rowOf(page, say, "antigravity");
      await row.focus();
      await shown(rowOf(page, say, "grok").getByText("1.0.2"));
      await attachmentShot(page, join(shots, language + "-while-one-checks.png"));
      await shown(rowOf(page, say, "opencode").getByText(say("settings.providers.status.error")));
      await shown(page.getByText(say("settings.providers.checkedNow")));
      assert.ok(await row.evaluate((link) => link.matches(":focus")));
      eachChangedByItself(await notesOf(page), say);
      await attachmentShot(page, join(shots, language + "-after.png"));
      await setPageSize(page, { width: 960, height: 640 });
      await attachmentShot(page, join(shots, language + "-small.png"));
    } finally {
      await app.close();
    }
  });
}

void test("Check again gives the keyboard its place back", LIMIT, async () => {
  const say = messagesOf("en");
  const app = await open(computer("instant-again"), { language: "en", appearance: "light" });
  const { page } = app;
  try {
    await checkedAt(page, say, "grok");
    const again = page.getByRole("button", { name: say("settings.providers.refresh") });
    await again.focus();
    await page.keyboard.press("Enter");
    await shown(page.getByRole("status").filter({ hasText: say("settings.providers.checking") }));
    await shown(page.getByText(say("settings.providers.checkedNow")));
    await shown(again.and(page.locator(":focus")));
  } finally {
    await app.close();
  }
});

void test(
  "the agent picker lists a tool's last models while the tool is asked",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const made = computer("instant-picker");
    const look = { language: "en", appearance: "dark" } as const;
    const first = await open(made, look);
    try {
      await checkedAt(first.page, say, "antigravity");
      await shown(detailOf(first.page).locator("[data-part=cli-model]"));
    } finally {
      await first.close();
    }
    writeFileSync(join(made.bin, "agy.stall"), "");
    const app = await open(made, look);
    const { page } = app;
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      await shown(page.getByText(say("start.named")));
      await send(page, say, "https://sample.example/jobs/7");
      const trigger = page.locator("[data-part=agent-picker]");
      await trigger.click();
      const popup = page.locator("[data-part=agent-popup]");
      await popup.getByRole("button", { name: "Antigravity", exact: true }).click();
      await shown(popup.getByRole("option").filter({ hasText: "two" }));
      await attachmentShot(page, join(shots, "en-picker.png"));
    } finally {
      await app.close();
    }
  },
);
