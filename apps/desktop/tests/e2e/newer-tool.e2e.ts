// Settings' Providers says when a newer version of a tool is out and updates it, from this test's own
// server in place of the registries. A switch in General ends the question.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts newer-tool
import assert from "node:assert/strict";
import { mkdirSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startedSites } from "../forms/server.ts";
import {
  freshFolder,
  LIMIT,
  providerRootOf,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { isolated } from "../../src/renderer/format.ts";
import { until } from "./held-tools.ts";
import { withoutHome } from "./limit-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { detailOf, plant, rowOf, select } from "./provider-steps.ts";

after(watchFront());
const shots = join(import.meta.dirname, "../../dist/e2e/newer-tool");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const CLAUDE = "/downloads.claude.ai/claude-code-releases/latest";
const CLAUDE_OF_NPM = "/registry.npmjs.org/@anthropic-ai%2Fclaude-code/latest";
const OPENCODE = "/registry.npmjs.org/opencode-ai/latest";

const ANSWERS = new Map([
  [CLAUDE, "2.2.0\n"],
  [CLAUDE_OF_NPM, '{"version":"2.2.0"}'],
  [OPENCODE, '{"version":"1.5.0"}'],
]);

/** Stands for every registry, and tells what it was asked. It answers once `up`. */
async function registries(up = true) {
  const asked: string[] = [];
  const site: { up: boolean; held?: Promise<void> } = { up };
  const server = createServer((request, response) => {
    asked.push(request.url ?? "");
    const said = ANSWERS.get(request.url ?? "");
    const answer = () => response.writeHead(site.up && said !== undefined ? 200 : 503).end(said);
    void (site.held ?? Promise.resolve()).then(answer);
  });
  const origin = await new Promise<string>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address === null || typeof address === "string") reject(new Error("No port"));
      else resolve(`http://127.0.0.1:${String(address.port)}`);
    });
  });
  startedSites.push(origin);
  return { asked, origin, site, close: () => server.close() };
}

/**
 * Claude Code 2.1.0 as its vendor's script installs it. Its `update` writes a line, waits for the
 * file `go`, then brings 2.2.0, or fails while the file `full` is there, which also leaves it broken
 * beside a file `breaks`.
 */
function claudeIn(folder: string, real = ".local/share/claude/versions/2.1.0") {
  const root = providerRootOf(folder);
  const file = (name: string) => join(root, name);
  const update = [
    'echo "Downloading 2.2.0"',
    `until [ -e '${file("go")}' ]; do sleep 0.1; done`,
    `if [ -e '${file("full")}' ]; then [ -e '${file("breaks")}' ] && : > '${file("version")}'; echo "Error: the disk is full" >&2; exit 1; fi`,
    `echo 2.2.0 > '${file("version")}'; exit`,
  ];
  const program = join(root, "home", real);
  plant(
    program,
    `if [ "$1" = update ]; then ${update.join("\n")}\nfi\necho "$(cat '${file("version")}') (Claude Code)"`,
  );
  writeFileSync(file("version"), "2.1.0");
  mkdirSync(file("bin"), { recursive: true });
  symlinkSync(program, join(root, "bin", "claude"));
  return file;
}

const behind = (page: Page, say: Say) =>
  rowOf(page, say, "claude").getByText(say("settings.providers.updateRow"));
const openClaude = (page: Page) => page.goto("applycalm://app/index.html#settings/claude");

const updateRow = (page: Page) => detailOf(page).locator("[data-part=update]");
const heardOf = (page: Page) => page.locator("[data-part=update-news]");
const claudeName = (say: Say) => say("settings.providers.names.claude");

async function pictured(page: Page, name: string) {
  await withoutHome(page);
  await page.screenshot({ path: join(shots, `${name}.png`) });
}

/** Closes Settings, and opens it again on Claude Code's page. */
async function reopen(page: Page, say: Say) {
  await page.getByRole("button", { name: say("settings.close"), exact: true }).click();
  await shown(updateRow(page), { state: "detached" });
  await openClaude(page);
}

const WORK = "claude-11111111-1111-4111-8111-111111111111";

/** Looks for the tool while its installer has it away, on the page of another account that runs it. */
async function awayFor(page: Page, say: Say, program: string) {
  const real = readlinkSync(program);
  rmSync(program);
  await page.getByRole("link", { name: /Work/ }).click();
  const detail = detailOf(page);
  await shown(detail.getByRole("heading", { name: /Work/ }));
  await page.getByRole("button", { name: say("settings.providers.refresh") }).click();
  await shown(detail.getByText(say("settings.providers.status.missing")).first());
  const install = detail.getByRole("button", { name: say("settings.providers.install") });
  assert.deepEqual(await install.allInnerTexts(), []);
  symlinkSync(real, program);
}

/** Presses Update, which goes on while Settings is closed, and fails on a full disk. */
async function failsOnce(page: Page, say: Say, file: (name: string) => string, picture: string) {
  const row = updateRow(page);
  writeFileSync(file("full"), "");
  await row.getByRole("button", { name: say("settings.providers.update"), exact: true }).click();
  await shown(row.getByText("Downloading 2.2.0"));
  // The pressed button went, and the keys stay at its row.
  const kept = () => row.evaluate((one) => document.activeElement === one.parentElement);
  await until("the keys at the row", kept);
  await shown(rowOf(page, say, "claude").getByText(say("settings.providers.updating")));
  await pictured(page, `updating-${picture}`);
  await reopen(page, say);
  await shown(row.getByText("Downloading 2.2.0"));
  writeFileSync(file("go"), "");
  await shown(row.getByRole("alert").getByText("Error: the disk is full"));
  const command = await row.locator("[data-part=update-command]").innerText();
  assert.equal(command.endsWith("/bin/claude update"), true, command);
  await pictured(page, `broke-${picture}`);
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(`Update brings the newer version, in ${language}`, LIMIT, async () => {
    const say = messagesOf(language);
    const folder = freshFolder(`newer-tool-${language}`);
    const file = claudeIn(folder);
    const site = await registries();
    const cue = { APPLYCALM_JOB_SYSTEMS: site.origin };
    const app = await startApp(folder, { language, appearance }, cue);
    try {
      const { page } = app;
      const picture = `${language}-${appearance}`;
      await setPageSize(page, { width: 1280, height: 800 });
      await openClaude(page);
      const row = updateRow(page);
      const name = claudeName(say);
      const versions = { version: isolated("2.2.0"), had: isolated("2.1.0") };
      await shown(row.getByText(say("settings.providers.updateOut", { name, ...versions })));
      await shown(behind(page, say));
      const status = say("settings.providers.updateRow");
      assert.equal(
        await heardOf(page).innerText(),
        say("settings.providers.changed", { name, status }),
      );
      assert.equal(await row.locator("[data-part=update-command]").count(), 0);
      await pictured(page, picture);

      await failsOnce(page, say, file, picture);
      rmSync(file("full"));
      rmSync(file("go"));
      await row.getByRole("button", { name: say("settings.providers.updateAgain") }).click();
      await shown(row.getByText("Downloading 2.2.0"));
      await reopen(page, say);
      await shown(detailOf(page).getByText("2.1.0", { exact: true }));
      writeFileSync(file("go"), "");
      const now = { name, version: isolated("2.2.0") };
      await shown(row.getByText(say("settings.providers.updatedAbout", now)));
      await shown(behind(page, say), { state: "detached" });
      // The page opened meanwhile reads the new version too.
      await shown(detailOf(page).getByText("2.2.0", { exact: true }));
      await pictured(page, `updated-${picture}`);
      // The page asked for this tool alone, once an hour whatever it shows.
      assert.deepEqual(site.asked, [CLAUDE]);
    } finally {
      site.close();
      await app.close();
    }
  });

void test(
  "an update that breaks the tool keeps its row, and another one waits",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("newer-tool-broken");
    const file = claudeIn(folder);
    writeFileSync(file("full"), "");
    writeFileSync(file("breaks"), "");
    writeFileSync(file("opencode"), "1.4.0");
    plant(
      join(providerRootOf(folder), "home", ".opencode", "bin", "opencode"),
      `[ "$1" = upgrade ] && echo "$2" > '${file("opencode")}'\ncat '${file("opencode")}'`,
    );
    const site = await registries();
    const cue = { APPLYCALM_JOB_SYSTEMS: site.origin };
    const app = await startApp(
      folder,
      { language: "en", appearance: "light", setups: [{ id: WORK, name: "Work" }] },
      cue,
    );
    try {
      const { page } = app;
      await openClaude(page);
      const row = updateRow(page);
      const update = { name: say("settings.providers.update"), exact: true };
      await row.getByRole("button", update).click();
      await shown(row.getByText("Downloading 2.2.0"));
      await awayFor(page, say, file("bin/claude"));
      await rowOf(page, say, "opencode").click();
      await row.getByRole("button", update).click();
      const opencode = say("settings.providers.names.opencode");
      await shown(row.getByText(say("settings.providers.updateWaitsAbout", { name: opencode })));
      await pictured(page, "waits");
      writeFileSync(file("go"), "");
      const now = { name: opencode, version: isolated("1.5.0") };
      await shown(row.getByText(say("settings.providers.updatedAbout", now)));

      // Claude Code no longer says its version, and its row still says why and can mend it.
      await rowOf(page, say, "claude").click();
      await shown(row.getByRole("alert").getByText("Error: the disk is full"));
      await shown(rowOf(page, say, "claude").getByText("2.1.0"), { state: "detached" });
      await shown(row.locator("[data-part=update-command]"));
      await pictured(page, "broken");
      rmSync(file("full"));
      await row.getByRole("button", { name: say("settings.providers.updateAgain") }).click();
      const mended = { name: claudeName(say), version: isolated("2.2.0") };
      await shown(row.getByText(say("settings.providers.updatedAbout", mended)));
    } finally {
      site.close();
      await app.close();
    }
  },
);

void test(
  "an account that runs the main program offers Update again once that is another one",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("newer-tool-inherited");
    const file = claudeIn(folder);
    writeFileSync(file("go"), "");
    const older = file("other/.local/share/claude/versions/2.1.0");
    plant(older, 'echo "2.1.0 (Claude Code)"');
    const site = await registries();
    const cue = { APPLYCALM_JOB_SYSTEMS: site.origin };
    const setups = [{ id: WORK, name: "Work" }];
    const app = await startApp(folder, { language: "en", appearance: "light", setups }, cue);
    try {
      const { page } = app;
      await openClaude(page);
      const row = updateRow(page);
      const update = row.getByRole("button", {
        name: say("settings.providers.update"),
        exact: true,
      });
      const openWork = async () => {
        await page.getByRole("link", { name: /Work/ }).click();
        await shown(detailOf(page).getByRole("heading", { name: /Work/ }));
      };
      await openWork();
      await update.click();
      await shown(row.getByText(say("settings.providers.updated"), { exact: true }));

      await select(page, say, "claude");
      const path = detailOf(page).getByLabel(say("settings.providers.pathLabel"));
      await path.fill(older);
      await path.press("Enter");
      await shown(update);
      await openWork();
      await shown(update);
    } finally {
      site.close();
      await app.close();
    }
  },
);

void test("a tool ApplyCalm can't update gives the command to run", LIMIT, async () => {
  const say = messagesOf("en");
  const folder = freshFolder("newer-tool-by-hand");
  // npm installed it, and this computer has no npm where ApplyCalm looks.
  const file = claudeIn(folder, "lib/node_modules/@anthropic-ai/claude-code/cli.js");
  const site = await registries();
  const cue = { APPLYCALM_JOB_SYSTEMS: site.origin };
  const app = await startApp(folder, { language: "en", appearance: "light" }, cue);
  try {
    const { page } = app;
    await openClaude(page);
    const row = updateRow(page);
    await shown(row.getByText(say("settings.providers.updateByHand")));
    const update = row.getByRole("button", { name: say("settings.providers.update"), exact: true });
    assert.equal(await update.count(), 0);
    const command = await row.locator("[data-part=update-command]").innerText();
    assert.equal(command.endsWith("@anthropic-ai/claude-code@2.2.0"), true, command);
    await pictured(page, "by-hand");
    await row.getByRole("button", { name: say("settings.providers.copyCommand") }).click();
    await shown(row.getByRole("button", { name: say("pack.copied") }));

    // The person ran it, and the row goes with the version it named.
    writeFileSync(file("version"), "2.2.0");
    await row.getByRole("button", { name: say("settings.providers.refresh") }).click();
    await shown(row, { state: "detached" });
    await shown(behind(page, say), { state: "detached" });
  } finally {
    site.close();
    await app.close();
  }
});

void test("a check that got no answer says so, and Check again asks again", LIMIT, async () => {
  const say = messagesOf("en");
  const folder = freshFolder("newer-tool-failed");
  claudeIn(folder);
  // A tool whose own check ends later brings no second question for one that already failed.
  const slow = join(providerRootOf(folder), "home", ".opencode", "bin", "opencode");
  plant(slow, 'sleep 1; echo "1.4.0"');
  const registry = await registries(false);
  const cue = { APPLYCALM_JOB_SYSTEMS: registry.origin };
  const app = await startApp(
    folder,
    { language: "en", appearance: "light", textSize: "larger" },
    cue,
  );
  try {
    const { page } = app;
    await openClaude(page);
    const row = updateRow(page);
    await shown(row.getByText(say("settings.providers.updateFailed")));
    assert.equal(await behind(page, say).count(), 0);
    await pictured(page, "failed");
    const heard = heardOf(page);
    const name = claudeName(say);
    const failed = { name, status: say("settings.providers.updateFailed") };
    const news = say("settings.providers.changed", failed);
    // The slower tool's own failure can stand under it by now.
    const lines = async () => (await heard.innerText()).split("\n");
    await until("the failure for a screen reader", async () => (await lines()).includes(news));
    await until("the slower tool's question", () => registry.asked.includes(OPENCODE));
    assert.deepEqual(registry.asked, [CLAUDE, OPENCODE]);
    registry.site.up = true;
    const { promise, resolve } = Promise.withResolvers<void>();
    registry.site.held = promise;
    await row.getByRole("button", { name: say("settings.providers.refresh") }).click();
    await shown(row.getByText(say("settings.providers.updateAsking")));
    resolve();
    await shown(behind(page, say));
    assert.equal(registry.asked.filter((one) => one === CLAUDE).length, 2);
    // With larger text the mark and the status don't fit on one line, and neither is cut.
    const line = rowOf(page, say, "claude").locator(".truncate");
    const cut = await line.evaluateAll(
      (words) => words.filter((w) => w.scrollWidth > w.clientWidth).length,
    );
    assert.equal(cut, 0);
    await pictured(page, "larger");
  } finally {
    registry.close();
    await app.close();
  }
});

void test("nothing is asked with the switch in General off", LIMIT, async () => {
  const say = messagesOf("en");
  const folder = freshFolder("newer-tool-off");
  claudeIn(folder);
  const site = await registries();
  const cue = { APPLYCALM_JOB_SYSTEMS: site.origin };
  const app = await startApp(folder, { language: "en", appearance: "light" }, cue);
  try {
    const { page } = app;
    await page.goto("applycalm://app/index.html#settings/general");
    const choice = page.getByRole("group", { name: say("settings.background.versions") });
    await shown(choice.first());
    await choice.first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(shots, "switch.png") });
    await choice.getByRole("radio", { name: say("settings.background.off") }).click();
    const before = site.asked.length;
    await openClaude(page);
    await shown(page.getByText(say("settings.providers.checkedNow")));
    assert.equal(await behind(page, say).count(), 0);
    assert.equal(site.asked.length, before);
    assert.equal(before, 0);
  } finally {
    site.close();
    await app.close();
  }
});
