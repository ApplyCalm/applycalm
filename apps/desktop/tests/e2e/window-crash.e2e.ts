// What the app does when its own window crashes or stops answering (ARCHITECTURE §9): the page
// comes back on the application it showed, with the notice above it. One that crashes again and
// again asks the person, and never loops.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts window-crash
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { startFormServer } from "../forms/server.ts";
import { appearIn } from "./appear.ts";
import { freshFolder, LIMIT, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { pressInBox } from "./box-file.ts";
import { crashWindow, notice, takeLog, windowAgain } from "./crash-steps.ts";
import { appWith, FIT_TURN, fitCard, importCvs, importTurn, toFitCard } from "./fit-steps.ts";
import { firstTurnCalls } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const here = dirname(fileURLToPath(import.meta.url));
const electron: unknown = createRequire(join(here, "..", "..", "package.json"))("electron");
const shots = join(here, "..", "..", "dist", "e2e", "window-crash");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const FORM = forms.pageUrl("greenhouse");
const PAGES = { link: forms.pageUrl("employer"), form: FORM };

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a window that crashed comes back on its application`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const turns = [importTurn(language), { calls: firstTurnCalls(FORM) }, FIT_TURN];
      const app = await appWith(`window-crash-${language}`, language, turns);
      const { userData } = app;
      try {
        await importCvs(app.page);
        await toFitCard(app.page, say, PAGES);
        const place = app.page.url();
        await crashWindow(userData);
        const { page, close } = await windowAgain(userData);
        try {
          await shown(notice(page).getByText(say("errors.windowBack")), { timeout: STEP_MS });
          await shown(notice(page).getByText(say("errors.windowBackDetail"), { exact: true }));
          assert.equal(page.url(), place);
          await fitCard(page, say);
          for (const appearance of ["light", "dark"] as const) {
            await appearIn(page, appearance);
            await notice(page)
              .locator("bdi")
              .evaluate((line) => {
                line.textContent =
                  "/Users/sample/Library/Application Support/ApplyCalm/logs/errors.log";
              });
            await page.screenshot({ path: join(shots, `${language}-${appearance}.png`) });
          }
          await notice(page)
            .getByRole("button", { name: say("errors.dismiss") })
            .click();
          await shown(notice(page), { state: "detached", timeout: STEP_MS });
        } finally {
          await close();
        }
        assert.match(takeLog(userData, `window-crash-${language}`), /windowBack\n.*crashed/);
      } finally {
        // The log names the crash, which the app's close would take for the test's failure.
        takeLog(userData, `window-crash-left-${language}`);
        await app.close();
      }
    },
  );
}

// Chromium calls no page stuck while DevTools is on it, so this one runs outside the app, in a
// window with no test connected to it.
void test("a window that stops answering is ended and comes back", LIMIT, async () => {
  if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
  const { ELECTRON_RUN_AS_NODE: _asNode, ...env } = process.env;
  const child = spawn(electron, [join(here, "window-hang-host.ts"), freshFolder("window-hang")], {
    stdio: ["ignore", "ignore", "pipe"],
    env,
  });
  let errors = "";
  child.stderr.on("data", (chunk: Buffer) => (errors += chunk.toString()));
  const code = await new Promise<number | null>((done) => child.once("exit", done));
  assert.equal(code, 0, errors);
});

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a window that keeps crashing asks, and Quit ends the app`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const userData = freshFolder(`window-loop-${language}`);
      const app = await startApp(userData, { language, appearance: "light" });
      try {
        await crashWindow(userData, 4);
        await pressInBox(userData, say("errors.windowKeepsTitle"), 0);
        const { page, close } = await windowAgain(userData);
        try {
          await shown(notice(page).getByText(say("errors.windowBack")), { timeout: STEP_MS });
        } finally {
          await close();
        }
        await crashWindow(userData, 4);
        await pressInBox(userData, say("errors.windowKeepsTitle"), 1);
        await app.quits();
        const logged = takeLog(userData, `window-loop-${language}`);
        assert.equal(logged.match(/windowBack/g)?.length, 8);
      } finally {
        takeLog(userData, `window-loop-left-${language}`);
        await app.close();
      }
    },
  );
}

void test("the app stayed in the background", neverInFront);
