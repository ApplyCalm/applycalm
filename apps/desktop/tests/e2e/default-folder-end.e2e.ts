// The default Codex folder, gone where CODEX_HOME names it: a job and a CV import end with words
// that name the folder, as Settings does, and pressing again once it exists runs the turn.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts default-folder-end
import assert from "node:assert/strict";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  fakeTasksFile,
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { dropFile } from "./cv-drop.ts";
import { firstTurnCalls, send, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const NOTICE = {
  job: "run.ended.folderUnusable",
  import: "import.refused.folderUnusable",
} as const;
const STOPPED = { job: "run.ended.stopped", import: "import.refused.stopped" } as const;
const NAMED = { job: "a job", import: "an import" } as const;

for (const language of ["en", "ar"] as const) {
  for (const flow of ["job", "import"] as const) {
    void test(
      `${NAMED[flow]} on a default Codex folder that is gone names the folder in ${language}`,
      LIMIT,
      async () => {
        const data = freshFolder(`default-folder-end-${flow}-${language}`);
        const home = join(freshFolder(`default-folder-end-home-${flow}-${language}`), "gone");
        const form = forms.pageUrl("greenhouse");
        const calls = flow === "job" ? firstTurnCalls(form) : [];
        writeFileSync(fakeHarnessFile(data), JSON.stringify({ turns: [{ calls }] }));
        const app = await startApp(data, { language, appearance: "light" }, { CODEX_HOME: home });
        const say = messagesOf(language);
        const { page } = app;
        const find = page.getByRole("button", { name: say("import.find") });
        try {
          await setPageSize(page, { width: 1280, height: 800 });
          if (flow === "job") await send(page, say, forms.pageUrl("employer"));
          else {
            await page.goto("applycalm://app/index.html#cv/import");
            await dropFile(page, "lina.pdf");
            await find.click();
          }
          await shown(page.getByText(say(NOTICE[flow])), { timeout: STEP_MS });
          assert.equal(await page.getByText(say(STOPPED[flow])).count(), 0);
          // No turn started in the missing folder, so the agent was told nothing.
          assert.equal(existsSync(fakeTasksFile(data)), false);
          mkdirSync(home, { mode: 0o700 });
          if (flow === "job") {
            await page.getByRole("button", { name: say("run.tryAgain") }).click();
            await siteCard(page, say, form);
          } else {
            await find.click();
            await shown(page.getByText(say("import.nothing")), { timeout: STEP_MS });
          }
        } finally {
          await app.close();
        }
      },
    );
  }
}
void test("the app stayed in the background", neverInFront);
