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
import { withoutHome } from "./limit-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { detailOf, plant, rowOf } from "./provider-steps.ts";

after(watchFront());
const shots = join(import.meta.dirname, "../../dist/e2e/newer-tool");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const CLAUDE = "/downloads.claude.ai/claude-code-releases/latest";

/** Stands for every registry, and tells what it was asked. Only Claude Code's answers. */
async function registries() {
  const asked: string[] = [];
  const server = createServer((request, response) => {
    asked.push(request.url ?? "");
    response.writeHead(request.url === CLAUDE ? 200 : 404).end("2.2.0\n");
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
  return { asked, origin, close: () => server.close() };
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
      await app.close();
      site.close();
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
    await app.close();
    site.close();
  }
});
