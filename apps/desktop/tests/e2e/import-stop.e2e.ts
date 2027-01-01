// A Stop on the CV import (ENGINEERING §2.3): while the agent sorts the files, Stop ends its run
// and the page goes back to the files with nothing saved, as the owner chose on 2026-12-07. Read my
// CVs then runs again.
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { count, localeOf } from "../../src/renderer/format.ts";
import {
  fakeHarnessFile,
  fakeRepliesFile,
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { comeBack, FILE, PROPOSE, proposes, read } from "./import-steps.ts";
import { heard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();

// Pictures of the sorting step with its Stop, for a designer to read (AGENTS.md, rule 30).
const shots = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "e2e", "stop");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

/**
 * Resolves once the import tool has answered the agent's proposal, with no fixed wait, and fails
 * past a step's time, so the test still closes the app.
 */
async function proposed(userData: string): Promise<unknown> {
  const deadline = Date.now() + STEP_MS;
  while (!existsSync(fakeRepliesFile(userData)) || heard(userData, PROPOSE.name).length === 0) {
    if (Date.now() > deadline) throw new Error("The import tool never answered the proposal");
    await setImmediate();
  }
  return heard(userData, PROPOSE.name)[0];
}

void test(
  "in ar, Stop ends the sorting, keeps nothing, and Read my CVs runs again",
  LIMIT,
  async () => {
    const say = messagesOf("ar");
    const file = "لينا.pdf";
    const userData = freshFolder("import-stop-ar");
    const propose = [proposes(file, null)];
    // The first turn proposes and keeps working until it is stopped. The second ends.
    const turns = [{ calls: propose, waits: true }, { calls: propose }];
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(userData, { language: "ar", appearance: "light" });
    try {
      await setPageSize(app.page, { width: 1280, height: 800 });
      await comeBack(app.page, say);
      await read(app.page, say, file);
      const stop = app.page.getByRole("button", { name: say("import.stop") });
      await shown(stop, { timeout: STEP_MS });
      // The tool has taken the proposal, and the turn goes on, when the person presses Stop.
      assert.notEqual(await proposed(userData), undefined, "the tool refused the proposal");
      await app.page.screenshot({ path: join(shots, "ar-sorting.png") });
      await stop.click();
      await shown(app.page.getByText(say("import.readyNote"), { exact: true }), {
        timeout: STEP_MS,
      });
      assert.equal(await stop.count(), 0);
      assert.equal(await app.page.getByText(say("import.found"), { exact: true }).count(), 0);
      const profile = await app.page.evaluate(() => window.applycalm.getProfile());
      assert.deepEqual(profile.jobs, []);
      const save = {
        cvs: [{ file, name: "Shop", title: "Bookseller" }],
        contact: {},
        keep: ["shop"],
      };
      const saved = await app.page.evaluate((input) => window.applycalm.saveCvImport(input), save);
      assert.deepEqual(saved, { kind: "refused" });
      await app.page.getByRole("button", { name: say("import.find") }).click();
      await shown(app.page.getByText(say("import.found"), { exact: true }), {
        timeout: STEP_MS,
      });
      // Save takes no title this long, so its field says so. What the person typed stays.
      const title = app.page.getByLabel(say("import.cvTitle")).first();
      const long = "بائعة كتب ".repeat(30).trim();
      await title.fill(long);
      await app.page.getByRole("button", { name: say("import.save") }).click();
      const max = count(200, localeOf("ar", "latn"));
      await shown(app.page.getByText(say("form.tooLong", { max }), { exact: true }));
      assert.equal(await title.inputValue(), long);
      await shown(app.page.getByRole("button", { name: say("import.save") }));
      await app.page.screenshot({ path: join(shots, "ar-too-long.png") });
    } finally {
      await app.close();
    }
  },
);

void test(
  "an active CV import prevents logout through a second name for the same folder",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("import-logout");
    const home = realpathSync(freshFolder("import-codex"));
    chmodSync(home, 0o700);
    const marker = join(home, "test-login");
    writeFileSync(marker, "chatgpt");
    const file = "lina.pdf";
    const id = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
    const turns = [{ calls: [proposes(file, null)], waits: true }];
    writeFileSync(fakeHarnessFile(folder), JSON.stringify({ turns }));
    const app = await startApp(
      folder,
      {
        language: "en",
        appearance: "light",
        codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
        codexAccounts: [{ id, name: "Work", home }],
      },
      { CODEX_HOME: home },
    );
    try {
      await comeBack(app.page, say);
      await read(app.page, say, file);
      await proposed(folder);
      const logout = () =>
        app.page.evaluate((account) => window.applycalm.signOutCodex(account), id);
      assert.equal((await logout()).kind, "busy");
      assert.equal(existsSync(marker), true);
      await app.page.getByRole("button", { name: say("import.stop") }).click();
      await shown(app.page.getByText(say("import.readyNote"), { exact: true }));
      assert.equal((await logout()).kind, "signedOut");
      assert.equal(existsSync(marker), false);
    } finally {
      await app.close();
    }
  },
);

void test(
  "Remove keeps a managed folder used by a CV import through the default login",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const data = freshFolder("import-remove");
    const id = "codex-33333333-3333-4333-8333-333333333333";
    const home = join(data, "codex-accounts", id, "home");
    mkdirSync(home, { recursive: true, mode: 0o700 });
    const turns = [{ calls: [proposes(FILE, null)], waits: true }];
    writeFileSync(fakeHarnessFile(data), JSON.stringify({ turns }));
    const app = await startApp(
      data,
      {
        language: "en",
        appearance: "light",
        codexAccounts: [{ id, name: "Work" }],
      },
      { CODEX_HOME: home },
    );
    try {
      await comeBack(app.page, say);
      await read(app.page, say);
      await proposed(data);
      const remove = () =>
        app.page.evaluate(
          (account) => window.applycalm.removeCodexAccount({ id: account, holdsDefault: true }),
          id,
        );
      assert.equal(await remove(), "busy");
      assert.equal(existsSync(home), true);
      await app.page.getByRole("button", { name: say("import.stop") }).click();
      await shown(app.page.getByText(say("import.readyNote"), { exact: true }));
      assert.notEqual(await remove(), "busy");
      assert.equal(existsSync(home), false);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
