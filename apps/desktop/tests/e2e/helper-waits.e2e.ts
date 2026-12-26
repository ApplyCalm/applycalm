// A helper that waits for the person's yes (ARCHITECTURE §3.7), through the real app in English and
// Arabic: its application's row says so from another application, and a Codex helper names the place
// its settings send to, and says when that is another one. The smallest window shows a model with a
// long name. The agents are scripted, and Codex and the providers' tools call no AI.
// It keeps pictures in apps/desktop/dist/e2e/helper-waits.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts helper-waits
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { addApplication } from "@applycalm/core/applications";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  freshFolder,
  LIMIT,
  providerRootOf,
  setPageSize,
  shown,
  shownWhen,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { fieldOf, openFind } from "./find-steps.ts";
import { FIT_TURN, IMPORT_TURN } from "./fit-steps.ts";
import { connected, picture, rowOf, stands, toFitTurn } from "./helper-steps.ts";
import { firstTurnCalls, JOB, send, siteCard } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/e2e/helper-waits");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const CODEX = fileURLToPath(new URL("../key-codex.ts", import.meta.url));
const SMALLEST = { width: 960, height: 640 } as const;
const TALL = { width: 960, height: 1100 } as const;

// Made-up data only (AGENTS.md, rule 8).
const OTHER = "Seed Librarian";
const PLACE = "https://llm.made-up.example";
const NEXT_PLACE = "https://second-place.made-up.example";
const LONG = "grok-made-up-model-with-a-very-long-name-for-reasoning-and-search-preview-2026-12";
const WORDS = {
  en: {
    first: "Compare the profile with the posting, line by line",
    second: "Check the dates of each role",
    third: "List what the posting asks for",
    answer: "The posting asks for garden planning software. Your profile does not show it.",
  },
  ar: {
    first: "قارن الملف بالإعلان سطرًا بعد سطر",
    second: "راجع تواريخ كل وظيفة",
    third: "اذكر ما يطلبه الإعلان",
    answer: "يطلب الإعلان برنامجًا لتخطيط الحدائق، ولا يظهر ذلك في ملفك.",
  },
} as const;

/** Whether the feed shows its newest entry. */
const feedAtEnd = (): boolean => {
  const feed = document.querySelector("[data-part=feed]");
  return feed !== null && feed.scrollHeight - feed.scrollTop - feed.clientHeight < 2;
};

/** Ends once the page has drawn two frames, so the feed has answered its new size. */
const answered = (): Promise<void> =>
  new Promise((done) => {
    requestAnimationFrame(() => requestAnimationFrame(() => done()));
  });

/** Another application, for the person to have open while the helper of the first one waits. */
async function addOther(userData: string): Promise<void> {
  mkdirSync(join(userData, "workspace"), { recursive: true });
  const added = addApplication({
    company: "Orchard Lane",
    roleTitle: OTHER,
    location: null,
    sourceUrl: "http://127.0.0.1:1/other",
    status: "in_progress",
  });
  await Effect.runPromise(Effect.provide(added, storageLayer(join(userData, "workspace"))));
}

const toCodex = (task: string) => ({
  name: "ac_delegate",
  arguments: { task, harness: "codex" },
});
const sidebarRow = (page: Page, role: string) =>
  page
    .locator("[data-part=sidebar-dock] nav[aria-labelledby] li")
    .filter({ has: page.getByRole("link", { name: new RegExp(role, "u") }) });
const box = (page: Page) => page.locator("#composer");

function withLongModel(name: string, language: "en" | "ar", waitForFind?: string) {
  const calls = firstTurnCalls(FORM).map((call) =>
    waitForFind !== undefined && call.name === "ac_site_confirm"
      ? { ...call, when: waitForFind }
      : call,
  );
  return connected(
    name,
    { language, appearance: "light" },
    [{ calls }, { calls: [], waits: true }],
    {
      seed: async (userData) => {
        const file = join(providerRootOf(userData), "bin", "models");
        writeFileSync(file, `  * ${LONG} (default)\n  - grok-two\n`);
      },
    },
  );
}

/** The row of the application whose helper waits says so while the person has another one open. */
async function waitsInSidebar(page: Page, say: Say, file: string) {
  const row = sidebarRow(page, JOB.role);
  await sidebarRow(page, OTHER).getByRole("link").click();
  await shown(page.locator('[aria-current="page"]').filter({ hasText: OTHER }));
  await shown(row.locator("[data-next]").getByText(say("waiting.short.helper"), { exact: true }));
  await picture(page, row, file);
  await row.getByRole("link").click();
}

for (const language of ["en", "ar"] as const) {
  const say = messagesOf(language);
  const words = WORDS[language];

  void test(
    `in ${language}, a Codex helper names where it would send the details, in its row and from the sidebar`,
    LIMIT,
    async () => {
      const cues = freshFolder(`helper-waits-cue-${language}`);
      const home = freshFolder(`helper-waits-home-${language}`);
      const [moves, proposes] = [join(cues, "moves"), join(cues, "proposes")];
      for (const [file, text] of [
        ["test-login", "apiKey"],
        ["plain-model", ""],
        ["runs-address", `${PLACE}/v1`],
      ] as const)
        writeFileSync(join(home, file), text);
      const app = await connected(
        `helper-waits-${language}`,
        { language, appearance: "light", cliModel: "claude/opus", codexPath: CODEX },
        [
          IMPORT_TURN,
          { calls: firstTurnCalls(FORM) },
          {
            calls: [
              toCodex(words.first),
              { ...toCodex(words.second), when: moves },
              ...FIT_TURN.calls.map((call) => ({ ...call, when: proposes })),
            ],
          },
          { calls: [], says: words.answer },
        ],
        { seed: addOther, cues: { CODEX_HOME: home } },
      );
      try {
        const { page } = app;
        await toFitTurn(page, say, LINK, FORM);
        const [first, second] = [rowOf(page, words.first), rowOf(page, words.second)];
        await shown(first.getByText(say("feed.helper.toPlace")), { timeout: STEP_MS });
        await shown(first.locator("[data-part=helper-place]").getByText(PLACE, { exact: true }));
        await shown(first.getByText(say("feed.helper.askCodex")));
        assert.equal(await first.getByText(say("feed.helper.moved")).count(), 0);
        await picture(page, first, join(shots, `${language}-place`));
        await waitsInSidebar(page, say, join(shots, `${language}-sidebar`));

        await first.getByRole("button", { name: say("feed.helper.allow"), exact: true }).click();
        await stands(first, say, "feed.helper.finished");
        const row = sidebarRow(page, JOB.role);
        await shown(row.locator("[data-next]"), { state: "detached", timeout: STEP_MS });

        // The account's settings now send elsewhere, so the yes to the first place does not count.
        writeFileSync(join(home, "runs-address"), `${NEXT_PLACE}/v1`);
        writeFileSync(moves, "");
        await shown(
          second.locator("[data-part=helper-place]").getByText(NEXT_PLACE, { exact: true }),
          { timeout: STEP_MS },
        );
        await shown(second.getByText(say("feed.helper.moved")));
        await picture(page, second, join(shots, `${language}-moved`));
        await second.getByRole("button", { name: say("feed.helper.refuse"), exact: true }).click();
        await shown(second.getByText(say("feed.helper.declined"), { exact: true }), {
          timeout: STEP_MS,
        });
        writeFileSync(proposes, "");
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, the smallest window shows a model with a long name in the list, the box and the row`,
    LIMIT,
    async () => {
      const app = await withLongModel(`helper-long-${language}`, language);
      try {
        const { page } = app;
        await setPageSize(page, SMALLEST);
        await send(page, say, LINK);
        await siteCard(page, say, FORM);
        await box(page).pressSequentially("@made-up");
        const list = page.locator("[data-part=models]");
        await shown(list.getByRole("option").filter({ hasText: LONG }), { timeout: STEP_MS });
        await picture(page, list, join(shots, `${language}-small-list`));
        await box(page).press("Enter");
        await box(page).pressSequentially(words.third);
        await picture(
          page,
          page.locator("[data-part=asked-model]"),
          join(shots, `${language}-small-chip`),
        );
        await box(page).press("Enter");
        const row = rowOf(page, words.third);
        await stands(row, say, "feed.helper.working");
        await shown(row.getByText(LONG));
        // The chip leaves the box as the row comes, and the feed still follows to that row.
        await shownWhen(page, feedAtEnd);
        // Who asked it and how it stands share a line, also in the narrowest feed beside Stop.
        const [asker, standing] = await Promise.all([
          row.getByText(say("feed.helper.yours"), { exact: true }).boundingBox(),
          row
            .getByText(say("feed.helper.working", { duration: "|" }).split("|")[0] ?? "")
            .boundingBox(),
        ]);
        assert.ok(asker !== null && standing !== null);
        assert.equal(Math.round(asker.y), Math.round(standing.y));
        await picture(page, row, join(shots, `${language}-small-row`));
      } finally {
        await app.close();
      }
    },
  );
}

for (const finding of [false, true]) {
  const mode = finding ? "with Find open" : "without Find";
  void test(
    `a site card that arrived ${mode} leaves the helper in view after a resize`,
    LIMIT,
    async () => {
      const say = messagesOf("en");
      const cue = finding ? join(freshFolder("helper-find"), "show-site") : undefined;
      const app = await withLongModel(finding ? "helper-find-card" : "helper-past-card", "en", cue);
      try {
        const { page } = app;
        await setPageSize(page, TALL);
        await send(page, say, LINK);
        if (cue !== undefined) {
          await shown(page.getByRole("button", { name: say("composer.stop"), exact: true }), {
            timeout: STEP_MS,
          });
          await openFind(page, say);
          writeFileSync(cue, "");
        }
        await siteCard(page, say, FORM);
        await shownWhen(page, feedAtEnd);
        await box(page).pressSequentially("@made-up");
        const list = page.locator("[data-part=models]");
        await shown(list.getByRole("option").filter({ hasText: LONG }), { timeout: STEP_MS });
        await box(page).press("Enter");
        await box(page).pressSequentially(WORDS.en.third);
        await box(page).press("Enter");
        const row = rowOf(page, WORDS.en.third);
        await stands(row, say, "feed.helper.working");
        await shownWhen(page, feedAtEnd);
        if (finding) {
          await fieldOf(page, say).press("Escape");
          await shown(fieldOf(page, say), { state: "detached" });
        }
        await setPageSize(page, SMALLEST);
        await page.evaluate(answered);
        assert.equal(await page.evaluate(feedAtEnd), true);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
