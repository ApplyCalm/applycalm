import assert from "node:assert/strict";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import {
  plantOpenCode,
  waitForCue,
} from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { freshFolder, LIMIT, providerRootOf, shown, startApp, watchFront } from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { send } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

after(watchFront());
const shots = join(import.meta.dirname, "../../dist/e2e/opencode-focus");
mkdirSync(shots, { recursive: true });
const openCode = { source: "direct", model: "openai/sample" } as const;

async function signIn(page: Page, bin: string) {
  await waitForCue(bin, "snapshot");
  writeFileSync(join(bin, "mistral"), "");
  await page.evaluate(() => {
    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new Event("focus"));
  });
}

void test("the picker keeps a pending OpenCode refresh across reopening", LIMIT, async () => {
  const folder = freshFolder("reopen");
  const bin = join(providerRootOf(folder), "bin");
  plantOpenCode(bin);
  writeFileSync(join(bin, "hold-auth"), "");
  const app = await startApp(folder, { language: "en", appearance: "light", openCode });
  const { page } = app;
  const say = messagesOf("en");
  try {
    await send(page, say, "https://sample.example/jobs/7");
    const trigger = page.locator("[data-part=agent-picker]");
    const popup = page.locator("[data-part=agent-popup]");
    await trigger.click();
    await signIn(page, bin);
    await page.keyboard.press("Escape");
    await shown(popup, { state: "hidden" });
    await trigger.click();
    await shown(popup.getByText(say("composer.checkingModels")));
    renameSync(join(bin, "hold-auth"), join(bin, "released"));
    const old = popup.getByText(say("settings.providers.openCode.signIn"));
    const model = popup.getByRole("option").filter({ hasText: "mistral/example" });
    await shown(old.or(model));
    assert.equal(await old.count(), 0, "Reopening lost the sign-in");
    assert.ok(await model.isEnabled());
  } finally {
    await app.close();
  }
});

for (const language of ["en", "ar"] as const) {
  const say = messagesOf(language);
  for (const view of ["settings", "job"] as const)
    void test(
      `a return during OpenCode discovery updates ${view} in ${language}`,
      LIMIT,
      async () => {
        const name = view + "-" + language;
        const folder = freshFolder(name);
        const bin = join(providerRootOf(folder), "bin");
        plantOpenCode(bin);
        writeFileSync(join(bin, "hold-auth"), "");
        const app = await startApp(folder, { language, appearance: "light", openCode });
        const { page } = app;
        try {
          if (view === "settings") await page.goto("applycalm://app/index.html#settings/opencode");
          else {
            await send(page, say, "https://sample.example/jobs/7");
            await page.locator("[data-part=agent-picker]").click();
          }
          await signIn(page, bin);
          renameSync(join(bin, "hold-auth"), join(bin, "released"));
          const old = page.getByText(say("settings.providers.openCode.signIn"));
          const model =
            view === "settings"
              ? page.locator("[data-part=opencode-model]")
              : page.getByRole("option").filter({ hasText: "mistral/example" });
          await shown(old.or(model));
          await attachmentShot(page, join(shots, name + ".png"));
          assert.equal(await old.count(), 0, "OpenCode still asks for sign-in");
          assert.ok(await model.isEnabled());
          await model.click();
          if (view === "settings")
            await shown(page.getByRole("option").filter({ hasText: "Mistral / Harbour" }));
          else
            await shown(
              page.locator("[data-part=agent-picker]").filter({ hasText: "mistral/example" }),
            );
          const calls = readFileSync(join(bin, "calls"), "utf8").trim().split("\n");
          assert.equal(calls.filter((call) => call === "auth").length, 2);
          assert.equal(calls.filter((call) => call === "session/delete").length, 1);
        } finally {
          await app.close();
        }
      },
    );
}
