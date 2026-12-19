import assert from "node:assert/strict";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import {
  plantOpenCode,
  waitForCue,
} from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { plantPi } from "../../../../packages/harness-bridge/tests/pi/installation.ts";
import {
  freshFolder,
  LIMIT,
  providerRootOf,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { send, shownId } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { claudeInstaller, detailOf, plant, rowOf } from "./provider-steps.ts";

after(watchFront());
const shots = join(import.meta.dirname, "../../dist/e2e/provider-return");
mkdirSync(shots, { recursive: true });

const tools = [
  ["claude", "claude"],
  ["antigravity", "agy"],
  ["opencode", "opencode"],
  ["grok", "grok"],
  ["kiro", "kiro-cli"],
] as const;

const returned = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));

for (const language of ["en", "ar"] as const) {
  const words = messagesOf(language);
  const missing = words("settings.providers.status.missing");
  const found = words("settings.providers.status.found");
  void test("Providers detects new and removed tools on return in " + language, LIMIT, async () => {
    const folder = freshFolder("return-tools-" + language);
    const bin = join(providerRootOf(folder), "bin");
    const app = await startApp(folder, { language, appearance: "light" });
    const { page } = app;
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      await page.goto("applycalm://app/index.html#settings/opencode");
      const detail = detailOf(page);
      const source = detail.locator("[data-part=opencode-source]");
      const install = detail.getByRole("button", { name: words("settings.providers.install") });
      await shown(install);
      const program = plantOpenCode(bin);
      for (const [, name] of tools) {
        if (name !== "opencode") copyFileSync(program, join(bin, name));
      }
      plantPi(bin);
      await returned(page);
      await shown(rowOf(page, words, "pi").getByText(found));
      await shown(source);
      await attachmentShot(page, join(shots, language + "-installed.png"));
      assert.equal(await source.count(), 1);
      for (const [id, name] of tools) {
        await shown(rowOf(page, words, id).getByText(found));
        assert.equal(await rowOf(page, words, id).getByText("2.6.1").count(), 1);
        renameSync(join(bin, name), join(bin, name + ".away"));
      }
      await returned(page);
      await shown(install);
      assert.equal(await source.count(), 0);
      for (const [id] of tools)
        assert.equal(await rowOf(page, words, id).getByText(missing).count(), 1);
      await attachmentShot(page, join(shots, language + "-removed.png"));
    } finally {
      await app.close();
    }
  });
}

void test(
  "a return keeps the focused Install button but blocks a second installation",
  LIMIT,
  async () => {
    const folder = freshFolder("return-keyboard");
    const bin = join(providerRootOf(folder), "bin");
    plant(join(bin, "curl"), 'touch "$(dirname "$0")/requested"');
    const app = await startApp(folder, { language: "en", appearance: "dark" });
    const { page } = app;
    const words = messagesOf("en");
    try {
      await page.goto("applycalm://app/index.html#settings/claude");
      const detail = detailOf(page);
      const install = detail.getByRole("button", { name: words("settings.providers.install") });
      await shown(install);
      await install.focus();
      plantOpenCode(bin);
      writeFileSync(join(bin, "hold-version"), "");
      await returned(page);
      await waitForCue(bin, "checking-version", STEP_MS);
      await shown(install);
      await page.keyboard.press("Enter");
      const held = (await install.count()) === 1 && (await install.isDisabled());
      writeFileSync(join(bin, "version-released"), "");
      assert.ok(held);
      await shown(
        rowOf(page, words, "opencode").getByText(words("settings.providers.status.found")),
      );
      assert.ok(await install.evaluate((button) => button.matches(":focus")));
      assert.ok(await install.isEnabled());
      assert.equal(existsSync(join(bin, "requested")), false);
    } finally {
      writeFileSync(join(bin, "version-released"), "");
      await app.close();
    }
  },
);

void test("a second return supersedes a slow OpenCode version check", LIMIT, async () => {
  const folder = freshFolder("return-overlap");
  const bin = join(providerRootOf(folder), "bin");
  const program = plantOpenCode(bin);
  const app = await startApp(folder, { language: "en", appearance: "dark" });
  const { page } = app;
  try {
    await setPageSize(page, { width: 960, height: 640 });
    await page.goto("applycalm://app/index.html#settings/opencode");
    const picker = page.locator("[data-part=opencode-source]");
    await shown(picker);
    await picker.focus();
    writeFileSync(join(bin, "hold-version"), "");
    await returned(page);
    await waitForCue(bin, "checking-version", STEP_MS);
    const blocked = await picker.isDisabled();
    renameSync(program, program + ".away");
    await returned(page);
    writeFileSync(join(bin, "version-released"), "");
    const words = messagesOf("en");
    await shown(
      rowOf(page, words, "opencode").getByText(words("settings.providers.status.missing")),
    );
    assert.equal(await picker.count(), 0);
    assert.ok(blocked);
  } finally {
    writeFileSync(join(bin, "version-released"), "");
    await app.close();
  }
});

for (const removed of [true, false])
  void test(
    (removed ? "removing OpenCode" : "disconnecting a provider") +
      " revokes its models while another provider is selected",
    LIMIT,
    async () => {
      const folder = freshFolder("return-direct-" + String(removed));
      const bin = join(providerRootOf(folder), "bin");
      const program = plantOpenCode(bin);
      writeFileSync(join(bin, "mistral"), "");
      const openCode = { source: "direct", model: "openai/sample" } as const;
      const app = await startApp(folder, { language: "en", appearance: "light", openCode });
      const { page } = app;
      const words = messagesOf("en");
      try {
        await send(page, words, "https://sample.example/jobs/7");
        await shown(page.locator("[data-part=agent-picker]"));
        const application = shownId(page);
        await page.goto("applycalm://app/index.html#settings/opencode");
        const picker = page.locator("[data-part=opencode-model]");
        await shown(picker);
        await picker.click();
        await shown(page.getByRole("option").filter({ hasText: "Mistral / Harbour" }));
        await page.keyboard.press("Escape");
        await rowOf(page, words, "claude").click();
        await shown(picker, { state: "hidden" });
        const file = removed ? program : join(bin, "mistral");
        renameSync(file, file + ".away");
        await returned(page);
        if (removed)
          await shown(
            rowOf(page, words, "opencode").getByText(words("settings.providers.status.missing")),
          );
        const accepted = await page.evaluate((pick) => window.applycalm.pickJobAgent(pick), {
          application,
          openCode: true as const,
          model: "mistral/example",
        });
        assert.equal(accepted, false);
        const log = join(freshFolder("removed-direct-" + String(removed)), "errors.log");
        renameSync(join(folder, "logs", "errors.log"), log);
        assert.match(readFileSync(log, "utf8"), /Unknown OpenCode direct model/);
      } finally {
        await app.close();
      }
    },
  );

for (const gap of [true, false])
  void test(
    "a replacement OpenCode does not inherit an unsaved source " +
      (gap ? "after removal" : "after an upgrade"),
    LIMIT,
    async () => {
      const folder = freshFolder("replacement-source-" + String(gap));
      const program = plantOpenCode(join(providerRootOf(folder), "bin"));
      const app = await startApp(folder, { language: "en", appearance: "light" });
      const { page } = app;
      const words = messagesOf("en");
      try {
        await page.goto("applycalm://app/index.html#settings/opencode");
        const source = page.locator("[data-part=opencode-source]");
        await shown(source);
        await source.click();
        await page
          .getByRole("option")
          .filter({ hasText: words("settings.providers.openCode.free") })
          .click();
        await shown(page.locator("[data-part=opencode-model]"));
        if (gap) {
          renameSync(program, program + ".away");
          await returned(page);
          await shown(source, { state: "hidden" });
          renameSync(program + ".away", program);
        } else plant(program, "echo 3.0.1");
        await returned(page);
        await shown(rowOf(page, words, "opencode").getByText(gap ? "2.6.1" : "3.0.1"));
        await shown(source);
        assert.equal(
          await source.getByText(words("settings.providers.openCode.choose")).count(),
          1,
        );
      } finally {
        await app.close();
      }
    },
  );

void test("a delayed installation check cannot revoke newer OpenCode models", LIMIT, async () => {
  const folder = freshFolder("return-replaced");
  const bin = join(providerRootOf(folder), "bin");
  const program = plantOpenCode(bin);
  const openCode = { source: "direct", model: "openai/sample" } as const;
  const app = await startApp(folder, { language: "en", appearance: "light", openCode });
  const { page } = app;
  try {
    await send(page, messagesOf("en"), "https://sample.example/jobs/7");
    await shown(page.locator("[data-part=agent-picker]"));
    const application = shownId(page);
    renameSync(program, join(bin, "claude"));
    writeFileSync(join(bin, "hold-version"), "");
    await returned(page);
    const scan = await page.evaluateHandle(() => ({
      result: window.applycalm.getProviders("others"),
    }));
    await waitForCue(bin, "checking-version", STEP_MS);
    plantOpenCode(bin);
    writeFileSync(join(bin, "mistral"), "");
    const ids = await page.evaluate(async () =>
      (await window.applycalm.getOpenCodeModels("refreshDirect")).map(({ id }) => id),
    );
    writeFileSync(join(bin, "version-released"), "");
    assert.ok(ids.includes("mistral/example"));
    const scanned = await scan.evaluate(async ({ result }) => (await result).providers);
    await scan.dispose();
    assert.equal(scanned.find(({ id }) => id === "opencode")?.state, "missing");
    const kept = await page.evaluate((pick) => window.applycalm.pickJobAgent(pick), {
      application,
      openCode: true as const,
      model: "mistral/example",
    });
    assert.equal(kept, true);
  } finally {
    writeFileSync(join(bin, "version-released"), "");
    await app.close();
  }
});

void test("an install starts a new full check even during a pending refresh", LIMIT, async () => {
  const folder = freshFolder("return-full");
  const bin = join(providerRootOf(folder), "bin");
  const next = join(folder, "next");
  const words = messagesOf("en");
  plant(join(bin, "curl"), 'while [ ! -e "$(dirname "$0")/finish" ]; do sleep 0.05; done');
  const app = await startApp(folder, { language: "en", appearance: "light" });
  const { page } = app;
  try {
    await page.goto("applycalm://app/index.html#settings/claude");
    const detail = detailOf(page);
    await detail.getByRole("button", { name: words("settings.providers.install") }).click();
    await shown(detail.getByRole("button", { name: words("settings.providers.cancelInstall") }));
    const program = plantOpenCode(bin);
    writeFileSync(join(bin, "hold-version"), "");
    const refresh = page.getByRole("button", { name: words("settings.providers.refresh") });
    await refresh.click();
    await waitForCue(bin, "checking-version", STEP_MS);
    await returned(page);
    await page.evaluate(() => window.applycalm.getSettings());
    writeFileSync(join(bin, "finish"), "");
    await shown(detail.getByText(words("settings.providers.installFailed")));
    const replacement = plantOpenCode(next);
    writeFileSync(join(next, "hold-version"), "");
    renameSync(replacement, program);
    writeFileSync(join(bin, "version-released"), "");
    await waitForCue(next, "checking-version", STEP_MS);
    plant(join(bin, "agy"), "echo 2.3.4");
    writeFileSync(join(next, "version-released"), "");
    await shown(refresh.and(page.locator(":enabled")));
    assert.equal(await rowOf(page, words, "antigravity").getByText("2.3.4").count(), 1);
  } finally {
    for (const path of [bin, next])
      if (existsSync(path)) writeFileSync(join(path, "version-released"), "");
    writeFileSync(join(bin, "finish"), "");
    await app.close();
  }
});

void test("a manual installation retires the earlier cancellation", LIMIT, async () => {
  const folder = freshFolder("cancel-found");
  const bin = join(providerRootOf(folder), "bin");
  const words = messagesOf("en");
  plant(join(bin, "curl"), "while :; do sleep 0.05; done");
  const app = await startApp(folder, { language: "en", appearance: "light" });
  const { page } = app;
  try {
    await page.goto("applycalm://app/index.html#settings/claude");
    const detail = detailOf(page);
    await detail.getByRole("button", { name: words("settings.providers.install") }).click();
    await detail.getByRole("button", { name: words("settings.providers.cancelInstall") }).click();
    const cancelled = detail.getByText(words("settings.providers.installCancelled"));
    await shown(cancelled);
    await shown(rowOf(page, words, "claude").getByText(words("settings.providers.status.missing")));
    plant(join(bin, "claude"), "echo 2.1.4");
    await returned(page);
    await shown(rowOf(page, words, "claude").getByText("2.1.4"));
    assert.equal(await cancelled.count(), 0);
  } finally {
    await app.close();
  }
});
void test(
  "a later full refresh cannot bring back a contradicted install notice",
  LIMIT,
  async () => {
    const folder = freshFolder("obsolete-notice");
    const root = providerRootOf(folder);
    const bin = join(root, "bin");
    claudeInstaller(root);
    const app = await startApp(folder, { language: "en", appearance: "light" });
    const { page } = app;
    const words = messagesOf("en");
    try {
      await page.goto("applycalm://app/index.html#settings/claude");
      const detail = detailOf(page);
      await detail.getByRole("button", { name: words("settings.providers.install") }).click();
      const notice = detail.getByText(
        words("settings.providers.installed", { name: words("settings.providers.names.claude") }),
      );
      await shown(notice);
      const row = rowOf(page, words, "claude");
      await shown(row.getByText("2.1.4"));
      renameSync(join(root, "home", ".local", "bin", "claude"), join(bin, "away"));
      await returned(page);
      await shown(row.getByText(words("settings.providers.status.missing")));
      assert.equal(await notice.count(), 0);
      plantOpenCode(bin);
      writeFileSync(join(bin, "hold-version"), "");
      await page.getByRole("button", { name: words("settings.providers.refresh") }).click();
      await waitForCue(bin, "checking-version", STEP_MS);
      const reappeared = await notice.count();
      writeFileSync(join(bin, "version-released"), "");
      assert.equal(reappeared, 0);
    } finally {
      writeFileSync(join(bin, "version-released"), "");
      await app.close();
    }
  },
);
