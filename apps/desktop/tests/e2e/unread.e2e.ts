// The sidebar's mark of an application that waits on the person since they last saw it, and Mark
// as unread (T3_FEATURES §2), in the real app and across a restart.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { askQuestion } from "@applycalm/core/questions";
import { endRun, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, shown, startApp, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/unread");
mkdirSync(shots, { recursive: true });

const roles = ["Garden Planner", "Head Baker"] as const;

const saved = (folder: string) => storageLayer(join(folder, "workspace"));

const seed = (folder: string) => {
  mkdirSync(join(folder, "workspace"));
  const add = Effect.forEach(roles, (roleTitle) =>
    addApplication({
      company: "Orchard Lane",
      roleTitle,
      location: null,
      sourceUrl: `http://127.0.0.1:1/${encodeURIComponent(roleTitle)}`,
      status: "in_progress",
    }),
  );
  return Effect.runPromise(Effect.provide(add, saved(folder)));
};

/** The agent asks something about `application` and its turn ends. */
const asks = (application: number) =>
  Effect.gen(function* () {
    const run = yield* startRun(application, "codex");
    yield* askQuestion(run, { question: "When could you start?" });
    yield* endRun(run, "ended");
  });

const row = (page: Page, role: string) =>
  page.locator("[data-part=sidebar]").getByRole("link", { name: new RegExp(role, "u") });
const mark = (page: Page, role: string) => row(page, role).locator("[data-unread]");

async function open(page: Page, role: string) {
  await row(page, role).click();
  await shown(row(page, role).and(page.locator('[aria-current="page"]')));
}

async function marksUnread(page: Page, say: Say, role: string) {
  await row(page, role).click({ button: "right" });
  await page.getByRole("option", { name: say("record.markUnread"), exact: true }).click();
}

for (const language of ["en", "ar"] as const) {
  void test(
    `a job that waits since the person last saw it is marked in ${language}`,
    LIMIT,
    async () => {
      const folder = freshFolder(`unread-${language}`);
      const [planner] = await seed(folder);
      assert.ok(planner !== undefined);
      const appearance = language === "en" ? "light" : "dark";
      const say = messagesOf(language);
      const first = await startApp(folder, { language, appearance });
      try {
        for (const role of roles) await open(first.page, role);
        assert.equal(await first.page.locator("[data-unread]").count(), 0);
      } finally {
        await first.close();
      }
      await Effect.runPromise(Effect.provide(asks(planner), saved(folder)));
      const { page, close } = await startApp(folder, { language, appearance });
      try {
        await setPageSize(page, { width: 1280, height: 768 });
        await shown(mark(page, "Garden Planner"));
        // A reader hears the job before that it is unread, and a pointer on the dot says so too.
        const words = await row(page, "Garden Planner").innerText();
        assert.ok(words.indexOf("Garden Planner") < words.indexOf(say("frame.unread")));
        assert.equal(await mark(page, "Garden Planner").getAttribute("title"), say("frame.unread"));
        await shown(
          row(page, "Garden Planner").getByText(say("waiting.short.question"), { exact: true }),
        );
        assert.equal(await mark(page, "Head Baker").count(), 0);
        await page.screenshot({ path: join(shots, `${language}-waits.png`) });
        await open(page, "Garden Planner");
        await shown(mark(page, "Garden Planner"), { state: "detached" });
        // The person's own mark stays on the open job until they open it again.
        await marksUnread(page, say, "Garden Planner");
        await shown(mark(page, "Garden Planner"));
        await open(page, "Head Baker");
        await shown(mark(page, "Garden Planner"));
        await open(page, "Garden Planner");
        await shown(mark(page, "Garden Planner"), { state: "detached" });
      } finally {
        await close();
      }
    },
  );
}

void test("the app never came to the front", () => neverInFront());
