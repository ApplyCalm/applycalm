// Settings' Providers says when a newer version of a tool is out and gives the command that brings
// it, from this test's own server in place of the registries. A switch in General ends the question.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts newer-tool
import assert from "node:assert/strict";
import { mkdirSync, realpathSync, rmSync, symlinkSync } from "node:fs";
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
import { detailOf, plant, rowOf } from "./provider-steps.ts";

after(watchFront());
const shots = join(import.meta.dirname, "../../dist/e2e/newer-tool");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const CLAUDE = "/downloads.claude.ai/claude-code-releases/latest";
const OPENCODE = "/registry.npmjs.org/opencode-ai/latest";

/** Stands for every registry, and tells what it was asked. Only Claude Code's answers, once `up`. */
async function registries(up = true) {
  const asked: string[] = [];
  const site: { up: boolean; held?: Promise<void> } = { up };
  const server = createServer((request, response) => {
    asked.push(request.url ?? "");
    const answer = () =>
      response.writeHead(site.up && request.url === CLAUDE ? 200 : 503).end("2.2.0\n");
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

/** Claude Code as its vendor's script installs it, saying `version`. */
function claudeAt(folder: string, version: string) {
  const root = providerRootOf(folder);
  const real = join(root, "home", ".local", "share", "claude", "versions", "2.1.0");
  plant(real, `echo "${version} (Claude Code)"`);
  return { real, link: join(root, "bin", "claude") };
}

const behind = (page: Page, say: Say) =>
  rowOf(page, say, "claude").getByText(say("settings.providers.updateRow"));
const openClaude = (page: Page) => page.goto("applycalm://app/index.html#settings/claude");

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(`a newer version shows with its command, in ${language}`, LIMIT, async () => {
    const say = messagesOf(language);
    const folder = freshFolder(`newer-tool-${language}`);
    const { real, link } = claudeAt(folder, "2.1.0");
    mkdirSync(join(link, ".."), { recursive: true });
    symlinkSync(real, link);
    const site = await registries();
    const cue = { APPLYCALM_JOB_SYSTEMS: site.origin };
    const app = await startApp(folder, { language, appearance }, cue);
    try {
      const { page } = app;
      await setPageSize(page, { width: 1280, height: 800 });
      await openClaude(page);
      const row = detailOf(page).locator("[data-part=update]");
      const words = say("settings.providers.updateOut", {
        name: say("settings.providers.names.claude"),
        version: isolated("2.2.0"),
        had: isolated("2.1.0"),
      });
      await shown(row.getByText(words));
      await shown(behind(page, say));
      const heard = page.locator("[data-part=update-news]");
      const news = say("settings.providers.changed", {
        name: say("settings.providers.names.claude"),
        status: say("settings.providers.updateRow"),
      });
      assert.equal(await heard.innerText(), news);
      const command = await row.locator("[data-part=update-command]").innerText();
      assert.equal(command.endsWith("/bin/claude update"), true, command);
      await withoutHome(page);
      await page.screenshot({ path: join(shots, `${language}-${appearance}.png`) });
      await row.getByRole("button", { name: say("settings.providers.copyCommand") }).click();
      await shown(row.getByRole("button", { name: say("pack.copied") }));

      // The person ran it, and the row goes with the version it named.
      claudeAt(folder, "2.2.0");
      await page.getByRole("button", { name: say("settings.providers.refresh") }).click();
      await shown(row, { state: "detached" });
      await shown(behind(page, say), { state: "detached" });
      // The page asked for this tool alone, once an hour whatever it shows.
      assert.deepEqual(site.asked, [CLAUDE]);
    } finally {
      site.close();
      await app.close();
    }
  });

void test("a check that got no answer says so, and Check again asks again", LIMIT, async () => {
  const say = messagesOf("en");
  const folder = freshFolder("newer-tool-failed");
  const { real, link } = claudeAt(folder, "2.1.0");
  mkdirSync(join(link, ".."), { recursive: true });
  symlinkSync(real, link);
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
    const row = detailOf(page).locator("[data-part=update]");
    await shown(row.getByText(say("settings.providers.updateFailed")));
    assert.equal(await behind(page, say).count(), 0);
    await withoutHome(page);
    await page.screenshot({ path: join(shots, "failed.png") });
    const heard = page.locator("[data-part=update-news]");
    const name = say("settings.providers.names.claude");
    const failed = { name, status: say("settings.providers.updateFailed") };
    const news = say("settings.providers.changed", failed);
    await until("the failure for a screen reader", async () => (await heard.innerText()) === news);
    await until("the slower tool's question", () => registry.asked.includes(OPENCODE));
    assert.deepEqual(registry.asked, [CLAUDE, OPENCODE]);
    registry.site.up = true;
    const { promise, resolve } = Promise.withResolvers<void>();
    registry.site.held = promise;
    await page.getByRole("button", { name: say("settings.providers.refresh") }).click();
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
    await withoutHome(page);
    await page.screenshot({ path: join(shots, "larger.png") });
  } finally {
    registry.close();
    await app.close();
  }
});

void test("nothing is asked with the switch in General off", LIMIT, async () => {
  const say = messagesOf("en");
  const folder = freshFolder("newer-tool-off");
  const { real, link } = claudeAt(folder, "2.1.0");
  mkdirSync(join(link, ".."), { recursive: true });
  symlinkSync(realpathSync(real), link);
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
