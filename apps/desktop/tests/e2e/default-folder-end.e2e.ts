// The default Codex folder, gone where CODEX_HOME names it or there but read-only: a job and a CV
// import end with words that name the folder, as Settings does, and pressing again once it can be
// used runs the turn.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts default-folder-end
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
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
import { appendOnlyFolder, openFolder } from "./append-only.ts";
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
// A folder that is gone, one that opens but can't be changed, as after `sudo codex login`, and one
// `access` passes that ApplyCalm can't save in, as Windows can refuse past what `access` checks.
const FOLDERS = {
  "is gone": { make: () => undefined, mend: (home: string) => mkdirSync(home, { mode: 0o700 }) },
  "is read-only": {
    make: (home: string) => mkdirSync(home, { mode: 0o500 }),
    mend: (home: string) => chmodSync(home, 0o700),
  },
  "is append-only": { make: appendOnlyFolder, mend: openFolder },
} as const;
// Both flows meet the folder in one check, so each kind of folder needs one of them.
const CASES = [
  { language: "en", flow: "job", kind: "is gone" },
  { language: "ar", flow: "import", kind: "is read-only" },
  { language: "ar", flow: "job", kind: "is append-only" },
] as const;

for (const { language, flow, kind } of CASES) {
  const folder = FOLDERS[kind];
  void test(
    `${NAMED[flow]} on a default Codex folder that ${kind} names the folder in ${language}`,
    LIMIT,
    async () => {
      const name = `${flow}-${kind.replaceAll(" ", "-")}-${language}`;
      const data = freshFolder(`default-folder-end-${name}`);
      const home = join(freshFolder(`default-folder-end-home-${name}`), "codex");
      folder.make(home);
      const form = forms.pageUrl("greenhouse");
      const calls = flow === "job" ? firstTurnCalls(form) : [];
      writeFileSync(fakeHarnessFile(data), JSON.stringify({ turns: [{ calls }] }));
      const app = await startApp(data, { language, appearance: "light" }, { CODEX_HOME: home });
      const say = messagesOf(language);
      const { page } = app;
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        if (flow === "job") await send(page, say, forms.pageUrl("employer"));
        else {
          await page.goto("applycalm://app/index.html#cv/import");
          await dropFile(page, "lina.pdf");
          await page.getByRole("button", { name: say("import.find"), exact: true }).click();
        }
        const words = { again: say("import.findAgain") };
        await shown(page.getByText(say(NOTICE[flow], words)), { timeout: STEP_MS });
        assert.equal(await page.getByText(say(STOPPED[flow])).count(), 0);
        // No turn started in the folder, so the agent was told nothing.
        assert.equal(existsSync(fakeTasksFile(data)), false);
        folder.mend(home);
        if (flow === "job") {
          await page.getByRole("button", { name: say("run.tryAgain") }).click();
          await siteCard(page, say, form);
        } else {
          const again = { name: say("import.findAgain"), exact: true };
          await page.getByRole("button", again).click();
          await shown(page.getByText(say("import.nothing")), { timeout: STEP_MS });
        }
      } finally {
        await app.close();
      }
    },
  );
}
void test("the app stayed in the background", neverInFront);
