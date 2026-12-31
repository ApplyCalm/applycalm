// Settings' Providers and the agent picker show what the last checks said at once, after a restart
// too, and each row changes with its own tool's answer, on stand-ins that answer on the test's word.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { Schema } from "effect";
import type { Page } from "playwright-core";
import type { ProviderId } from "../../src/shared/providers.ts";
import { LIMIT, setPageSize, shown, watchFront } from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import {
  type Computer,
  computer,
  EMAIL,
  fails,
  hold,
  holdCodex,
  open,
  release,
  releaseCodex,
  replace,
  timesAsked,
  until,
  upgrade,
} from "./held-tools.ts";
import { send } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { detailOf, rowOf } from "./provider-steps.ts";

after(watchFront());
const shots = join(import.meta.dirname, "../../dist/e2e/providers-instant");
mkdirSync(shots, { recursive: true });

const keptIn = ({ folder }: Computer) => readFileSync(join(folder, "provider-status.json"), "utf8");

/** Opens `place` and waits until every check of the visit has answered. */
async function checkedAt(page: Page, say: Say, place: string) {
  await page.goto(`applycalm://app/index.html#settings/${place}`);
  await shown(page.getByText(say("settings.providers.checkedNow")));
}

const MODEL = "[data-part=menu-models]";
const SECTIONS = "[data-part=provider-detail] > :last-child > *";

/**
 * Opens `place` in Settings and notes each thing the header and the rows say, by the provider's
 * id, from their first frame on, and where the rows and `parts` of the page stand.
 */
const noteFrames = (page: Page, place: string, parts: string) =>
  page.evaluate(
    ([address, selector]) => {
      const notes: Record<string, string>[] = [];
      Object.assign(window, { frameNotes: notes });
      const look = () => {
        const list = document.querySelector("[data-part=providers]");
        const rows = [...(list?.querySelectorAll<HTMLAnchorElement>("ul li a") ?? [])];
        const more = [...document.querySelectorAll<HTMLElement>(selector)];
        const header = list?.querySelector<HTMLElement>("[role=status]:not([data-part])");
        const note: Record<string, string> = {
          header: header?.innerText ?? "",
          place: [...rows, ...more].map((part) => part.getBoundingClientRect().top).join(" "),
          page: more.map((part) => part.innerText).join("\n"),
        };
        for (const row of rows)
          note[row.href.replace(/^.*\//, "")] = row.innerText.replaceAll("\n", " ");
        if (rows.length > 0 && JSON.stringify(note) !== JSON.stringify(notes.at(-1)))
          notes.push(note);
        requestAnimationFrame(look);
      };
      look();
      location.hash = address;
    },
    [`settings/${place}`, parts] as const,
  );

const Notes = Schema.Array(Schema.Record(Schema.String, Schema.String));
type Notes = typeof Notes.Type;

const notesOf = async (page: Page) =>
  Schema.decodeUnknownSync(Notes)(
    await page.evaluate((): unknown => Reflect.get(window, "frameNotes")),
  );

/** What one part said, each thing once, in the order it said them. */
const saidBy = (notes: Notes, part: string) =>
  notes.map((note) => note[part]).filter((said, index, all) => said !== all[index - 1]);

/** A tool's version and status. */
type Said = readonly [version: string, state: "ready" | "checking" | "error"];

/** A row of the list, as its words read. */
const rowWords =
  (say: Say) =>
  (id: ProviderId, [version, state]: Said) =>
    [say(`settings.providers.names.${id}`), version, say(`settings.providers.status.${state}`)]
      .filter((word) => word !== "")
      .join(" ");

/** The tools whose version check waits until the page has shown its first frame. */
const HELD = ["grok", "claude", "antigravity"] as const;
/** Those of another version than last time. */
const UPDATED = ["grok", "claude"] as const;

const last = {
  codex: ["0.174.0", "ready"],
  claude: ["", "checking"],
  opencode: ["1.18.4", "ready"],
  grok: ["1.0.1", "ready"],
  antigravity: ["1.2.3", "ready"],
  kiro: ["1.2.3", "ready"],
  pi: ["1.10.0", "ready"],
} as const;
const answers = {
  opencode: ["", "error"],
  grok: ["1.0.2", "ready"],
  claude: ["2.9.9", "ready"],
} as const;

/** Each row showed what was last known from its first frame and changed with its own answers alone. */
function eachChangedByItself(notes: Notes, say: Say) {
  const status = rowWords(say);
  assert.equal(saidBy(notes, "place").length, 1, "nothing moved");
  const list = ["title", "help", "choose"].map((part) => say(`settings.menuModels.${part}`));
  assert.deepEqual(saidBy(notes, "page"), [list.join("\n")]);
  for (const id of ["codex", "antigravity", "kiro", "pi"] as const)
    assert.deepEqual(saidBy(notes, id), [status(id, last[id])]);
  assert.deepEqual(saidBy(notes, "opencode"), [
    status("opencode", last.opencode),
    status("opencode", answers.opencode),
  ]);
  // What an older version said of its sign-in is dropped, so a new one is asked before it is ready.
  for (const id of UPDATED)
    assert.deepEqual(saidBy(notes, id), [
      status(id, last[id]),
      status(id, [answers[id][0], "checking"]),
      status(id, answers[id]),
    ]);
  assert.deepEqual(saidBy(notes, "header"), [
    say("settings.providers.updatingLast"),
    say("settings.providers.checkedNow"),
  ]);
}

void test("the list is there at once after a restart in ar", LIMIT, async () => {
  const look = { language: "ar", appearance: "dark" } as const;
  const say = messagesOf("ar");
  const status = rowWords(say);
  const made = computer("instant-ar");
  upgrade(made, "opencode", "1.18.4");
  const first = await open(made, look);
  try {
    await checkedAt(first.page, say, "antigravity");
    await shown(detailOf(first.page).locator(MODEL));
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

  // Claude Code is another tool now, Grok Build another version, and OpenCode fails.
  replace(made, "claude", "2.9.9 (Claude Code)");
  upgrade(made, "grok", "grok 1.0.2");
  fails(made, "opencode", "version");
  for (const tool of [...HELD, "opencode"] as const) hold(made, tool, "version");
  for (const tool of UPDATED) hold(made, tool, "models");
  const app = await open(made, look);
  const { page } = app;
  const says = (id: ProviderId, words: string) =>
    until(words, async () => (await notesOf(page)).at(-1)?.[id] === words);
  try {
    await setPageSize(page, { width: 1280, height: 800 });
    await noteFrames(page, "antigravity", MODEL);
    const row = rowOf(page, say, "antigravity");
    await row.focus();
    await says("claude", status("claude", last.claude));
    for (const tool of HELD) release(made, tool, "version");
    for (const tool of UPDATED) {
      await says(tool, status(tool, [answers[tool][0], "checking"]));
      release(made, tool, "models");
      await says(tool, status(tool, answers[tool]));
    }
    // OpenCode's check fails, so it ends with the same words if the wait outlasts its time limit.
    release(made, "opencode", "version");
    await says("opencode", status("opencode", answers.opencode));
    await shown(page.getByText(say("settings.providers.checkedNow")));
    assert.ok(await row.evaluate((link) => link.matches(":focus")));
    eachChangedByItself(await notesOf(page), say);
    // A screen reader hears of the one tool whose status changed.
    const news = page.locator("[data-part=row-news]");
    const name = say("settings.providers.names.opencode");
    const error = say("settings.providers.status.error");
    assert.equal(
      await news.textContent(),
      say("settings.providers.changed", { name, status: error }),
    );
    await attachmentShot(page, join(shots, "ar-after.png"));
    await setPageSize(page, { width: 960, height: 640 });
    await attachmentShot(page, join(shots, "ar-small.png"));
  } finally {
    await app.close();
  }
});

void test("Codex's page keeps its place while it checks in en", LIMIT, async () => {
  const look = { language: "en", appearance: "light" } as const;
  const say = messagesOf("en");
  const made = computer("instant-codex-en");
  const first = await open(made, look);
  try {
    await checkedAt(first.page, say, "codex");
    await shown(detailOf(first.page).getByText(EMAIL));
  } finally {
    await first.close();
  }
  holdCodex(made);
  const app = await open(made, look);
  const { page } = app;
  try {
    await setPageSize(page, { width: 1280, height: 800 });
    await noteFrames(page, "codex", SECTIONS);
    const codex = rowOf(page, say, "codex");
    await shown(codex.locator("[data-slow]"));
    // The tick alone gives way, on the row and on the page. The word and the version stay.
    await shown(codex.getByText(say("settings.providers.status.ready")));
    await shown(detailOf(page).locator("[data-slow]"));
    await shown(rowOf(page, say, "grok").getByText("1.0.1"));
    await shown(page.getByText(say("settings.providers.updatingLast")));
    assert.equal(saidBy(await notesOf(page), "place").length, 1, "nothing moved at first");
    await attachmentShot(page, join(shots, "en-codex-checks.png"));
    await setPageSize(page, { width: 960, height: 640 });
    await attachmentShot(page, join(shots, "en-codex-checks-small.png"));
    await setPageSize(page, { width: 1280, height: 800 });
    await noteFrames(page, "codex", SECTIONS);
    releaseCodex(made);
    await shown(detailOf(page).getByText(EMAIL));
    await shown(page.getByText(say("settings.providers.checkedNow")));
    assert.equal(await page.locator("[data-slow]").count(), 0);
    assert.equal(saidBy(await notesOf(page), "place").length, 1, "nothing moved");
  } finally {
    await app.close();
  }
});

void test("Check again gives the keyboard its place back", LIMIT, async () => {
  const say = messagesOf("en");
  const made = computer("instant-again");
  const app = await open(made, { language: "en", appearance: "light" });
  const { page } = app;
  try {
    await checkedAt(page, say, "grok");
    holdCodex(made);
    const again = page.getByRole("button", { name: say("settings.providers.refresh") });
    await again.focus();
    await page.keyboard.press("Enter");
    await shown(page.getByRole("status").getByText(say("settings.providers.updatingLast")));
    assert.ok(await again.isDisabled());
    releaseCodex(made);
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
      await checkedAt(first.page, say, "grok");
      await shown(detailOf(first.page).locator(MODEL));
    } finally {
      await first.close();
    }
    writeFileSync(join(made.real, "models"), "  * grok-one (default)\n  - grok-three\n");
    hold(made, "grok", "models");
    const before = timesAsked(made, "grok", "models");
    const app = await open(made, look);
    const { page } = app;
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      await shown(page.getByText(say("start.named")));
      await send(page, say, "https://sample.example/jobs/7");
      await page.locator("[data-part=agent-picker]").click();
      const popup = page.locator("[data-part=agent-popup]");
      const name = say("settings.providers.names.grok");
      await popup.getByRole("button", { name, exact: true }).click();
      const model = (id: string) => popup.getByRole("option").filter({ hasText: id });
      await shown(model("grok-two"));
      await attachmentShot(page, join(shots, "en-picker.png"));
      await until("Grok Build asked", () => timesAsked(made, "grok", "models") > before);
      assert.equal(await model("grok-three").count(), 0);
      release(made, "grok", "models");
      await shown(model("grok-three"));
      assert.equal(await model("grok-two").count(), 0);
    } finally {
      await app.close();
    }
  },
);
