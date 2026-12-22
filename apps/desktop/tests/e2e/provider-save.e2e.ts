import assert from "node:assert/strict";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { dropFile } from "./cv-drop.ts";
import { untilEnded } from "./fill-steps.ts";
import { endings, send } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const WORK = { id: "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d", name: "Work" };
const NOTICE = { job: "run.ended.homeChanged", import: "import.refused.homeChanged" } as const;
const NAMED = { job: "a job", import: "an import" } as const;

for (const language of ["en", "ar"] as const) {
  for (const flow of ["job", "import"] as const) {
    void test(
      `${NAMED[flow]} whose account folder goes while it asks about the provider names the folder in ${language}`,
      LIMIT,
      async () => {
        const folder = freshFolder(`provider-save-${flow}-${language}`);
        const account = join(folder, "codex-accounts", WORK.id);
        mkdirSync(join(account, "home"), { recursive: true, mode: 0o700 });
        const turns = [{ calls: [], unconfirmedProvider: "https://llm.example.com/v1" }];
        writeFileSync(fakeHarnessFile(folder), JSON.stringify({ turns }));
        const app = await startApp(folder, {
          language,
          appearance: "light",
          codexAccounts: [WORK],
          codexAccount: WORK.id,
        });
        const say = messagesOf(language);
        const { page } = app;
        try {
          await setPageSize(page, { width: 1280, height: 800 });
          const yes = page.getByRole("button", { name: say("import.providerYes") });
          if (flow === "job") await send(page, say, forms.pageUrl("employer"));
          else {
            await page.goto("applycalm://app/index.html#cv/import");
            await dropFile(page, "lina.pdf");
            await page.getByRole("button", { name: say("import.find") }).click();
          }
          await shown(yes, { timeout: STEP_MS });
          rmSync(account, { recursive: true, force: true });
          await yes.click();
          await shown(page.getByText(say(NOTICE[flow])), { timeout: STEP_MS });
          assert.equal(await yes.count(), 0);
        } finally {
          await app.close();
        }
      },
    );
  }
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  void test(
    `a job keeps no answer about a provider whose address ApplyCalm cannot tell in ${language}`,
    LIMIT,
    async () => {
      const folder = freshFolder(`provider-each-${language}`);
      const turns = [
        { calls: [], unconfirmedService: "Amazon Bedrock" },
        { calls: [], waits: true },
      ];
      writeFileSync(fakeHarnessFile(folder), JSON.stringify({ turns }));
      const app = await startApp(folder, { language, appearance });
      const say = messagesOf(language);
      const { page } = app;
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await send(page, say, forms.pageUrl("employer"));
        const yes = page.getByRole("button", { name: say("import.providerYes") });
        await shown(yes, { timeout: STEP_MS });
        await shown(page.getByText(say("import.providerEachTime")));
        const picture = `../../dist/oc-consent/${language}-${appearance}-each-job.png`;
        await page.screenshot({ path: join(import.meta.dirname, picture) });
        // The card stays until the next turn begins, so a double click presses the button twice.
        await yes.dblclick();
        await shown(yes, { state: "hidden", timeout: STEP_MS });
        await untilEnded(page, "working");
        assert.deepEqual(await endings(page), ["failed", "working"]);
        assert.equal(existsSync(join(folder, "codex-provider.json")), false);
      } finally {
        await app.close();
      }
    },
  );
}
void test("the app stayed in the background", neverInFront);
