import assert from "node:assert/strict";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import {
  plantOpenCode,
  waitForCue,
} from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { freshFolder, LIMIT, STEP_MS, providerRootOf, shown, startApp, watchFront } from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { send, shownId } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

after(watchFront());
const shots = join(import.meta.dirname, "../../dist/e2e/opencode-focus");
mkdirSync(shots, { recursive: true });
const openCode = { source: "direct", model: "openai/sample" } as const;
const first = "mistral/example";

async function openFavorites(page: Page) {
  await page.evaluate(
    (models) => {
      localStorage.setItem(
        "applycalm.model.favorites",
        JSON.stringify(models.map((model) => ({ source: "openCode", model }))),
      );
    },
    [first, openCode.model, "opencode/unsupported"],
  );
  await send(page, messagesOf("en"), "https://sample.example/jobs/7");
  await page.locator("[data-part=agent-picker]").click();
  return page.locator("[data-part=agent-popup]");
}

for (const scenario of ["reorder", "disconnect", "typing"] as const) {
  const listed = scenario === "reorder";
  void test(
    "the highlighted OpenCode favorite cannot switch providers during " + scenario,
    LIMIT,
    async () => {
      const folder = freshFolder("favorite-order");
      const bin = join(providerRootOf(folder), "bin");
      plantOpenCode(bin);
      for (const cue of ["hold-auth", "connected"]) writeFileSync(join(bin, cue), "");
      if (listed) writeFileSync(join(bin, "mistral"), "");
      const app = await startApp(folder, {
        language: "en",
        appearance: "light",
        directInPicker: true,
      });
      const { page } = app;
      try {
        const menu = await openFavorites(page);
        const trigger = page.locator("[data-part=agent-picker]");
        await waitForCue(bin, "snapshot", STEP_MS);
        const options = menu.getByRole("option");
        await shown(options.filter({ hasText: first }));
        assert.equal(await options.filter({ hasText: "opencode/unsupported" }).count(), 0);
        const search = menu.getByRole("combobox");
        if (scenario === "typing") {
          await search.fill("amp");
          await search.press("l");
        } else await search.press("ArrowDown");
        const highlighted = menu.locator("[role=option][data-highlighted]");
        assert.equal(await highlighted.textContent(), first);
        renameSync(join(bin, "hold-auth"), join(bin, "released"));
        await shown(
          menu
            .locator("[role=option]:not([aria-disabled=true])")
            .filter({ hasText: openCode.model }),
        );
        assert.equal(await search.evaluate((input) => input === document.activeElement), true);
        if (scenario === "typing") assert.equal(await search.inputValue(), "ampl");
        assert.deepEqual(await highlighted.allTextContents(), listed ? [first] : []);
        await search.press("Enter");
        if (listed) await shown(trigger.filter({ hasText: /mistral|openai/ }));
        const selected = await page.evaluate(
          async (id) => (await window.applycalm.getJob(id)).agent,
          shownId(page),
        );
        assert.equal(selected.model, listed ? first : null);
        assert.equal(!!selected.openCode, listed);
        await search.press("Alt+ArrowDown");
        assert.equal(
          await page.evaluate(() =>
            localStorage.getItem("applycalm.model.favorites")?.includes("openai/sample"),
          ),
          true,
        );
      } finally {
        await app.close();
      }
    },
  );
}

void test("a recheck keeps disconnected favorites out of the list", LIMIT, async () => {
  const folder = freshFolder("favorite-recheck");
  const bin = join(providerRootOf(folder), "bin");
  plantOpenCode(bin);
  writeFileSync(join(bin, "connected"), "");
  const app = await startApp(folder, { language: "en", appearance: "light", directInPicker: true });
  const { page } = app;
  try {
    const menu = await openFavorites(page);
    await shown(
      menu.locator("[role=option]:not([aria-disabled=true])").filter({ hasText: openCode.model }),
    );
    writeFileSync(join(bin, "hold-auth"), "");
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await waitForCue(bin, "snapshot", STEP_MS);
    const missing = await menu.getByRole("option").filter({ hasText: first }).count();
    renameSync(join(bin, "hold-auth"), join(bin, "released"));
    assert.equal(missing, 0);
  } finally {
    await app.close();
  }
});

async function signIn(page: Page, bin: string) {
  await waitForCue(bin, "snapshot", STEP_MS);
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

for (const when of ["before", "after"] as const)
  void test(`a disconnect ${when} closing the picker revokes the old model`, LIMIT, async () => {
    const folder = freshFolder("disconnect-" + when);
    const bin = join(providerRootOf(folder), "bin");
    plantOpenCode(bin);
    for (const cue of ["hold-auth", "connected", "mistral"]) writeFileSync(join(bin, cue), "");
    const app = await startApp(folder, { language: "en", appearance: "light", openCode });
    const { page } = app;
    try {
      await send(page, messagesOf("en"), "https://sample.example/jobs/7");
      await page.locator("[data-part=agent-picker]").click();
      await waitForCue(bin, "snapshot", STEP_MS);
      const disconnect = async () => {
        renameSync(join(bin, "mistral"), join(bin, "removed"));
        await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      };
      if (when === "before") await disconnect();
      await page.keyboard.press("Escape");
      await shown(page.locator("[data-part=agent-popup]"), { state: "hidden" });
      if (when === "after") await disconnect();
      const joined = await page.evaluateHandle(() => ({
        models: window.applycalm.getOpenCodeModels("direct"),
      }));
      renameSync(join(bin, "hold-auth"), join(bin, "released"));
      const ids = await joined.evaluate(async ({ models }) =>
        (await models).map((model) => model.id),
      );
      await joined.dispose();
      const saved = await page.evaluate(async (application) => {
        const kept = await window.applycalm.pickJobAgent({
          application,
          openCode: true,
          model: "mistral/example",
        });
        return { kept, model: (await window.applycalm.getJob(application)).agent.model };
      }, shownId(page));
      assert.deepEqual(saved, { kept: false, model: openCode.model });
      assert.deepEqual(ids, [openCode.model]);
      const log = join(freshFolder("revoked-" + when), "expected.log");
      renameSync(join(folder, "logs", "errors.log"), log);
      assert.match(readFileSync(log, "utf8"), /Unknown OpenCode direct model/);
    } finally {
      await app.close();
    }
  });

void test("a new workspace page rechecks a connection lost during reload", LIMIT, async () => {
  const folder = freshFolder("reload-job");
  const bin = join(providerRootOf(folder), "bin");
  plantOpenCode(bin);
  for (const cue of ["hold-auth", "hold-second", "mistral"]) writeFileSync(join(bin, cue), "");
  const app = await startApp(folder, { language: "en", appearance: "light", openCode });
  const { page } = app;
  const say = messagesOf("en");
  try {
    await send(page, say, "https://sample.example/jobs/7");
    const trigger = page.locator("[data-part=agent-picker]");
    await trigger.click();
    await waitForCue(bin, "snapshot", STEP_MS);
    await page.reload();
    await shown(trigger);
    renameSync(join(bin, "hold-auth"), join(bin, "released"));
    await waitForCue(bin, "second-snapshot", STEP_MS);
    renameSync(join(bin, "mistral"), join(bin, "removed"));
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await trigger.click();
    const popup = page.locator("[data-part=agent-popup]");
    await shown(popup.getByText(say("composer.checkingModels")));
    renameSync(join(bin, "hold-second"), join(bin, "second-released"));
    const instruction = popup.getByText(say("settings.providers.openCode.signIn"));
    const revoked = popup.getByRole("option").filter({ hasText: "mistral/example" });
    await shown(instruction.or(revoked));
    assert.equal(await revoked.count(), 0, "A fresh page accepted a disconnected model");
  } finally {
    await app.close();
  }
});

for (const language of ["en", "ar"] as const)
  void test(
    `a refresh keeps the OpenCode session deletion warning in ${language}`,
    LIMIT,
    async () => {
      const folder = freshFolder("delete-" + language);
      const bin = join(providerRootOf(folder), "bin");
      plantOpenCode(bin);
      for (const cue of ["hold-auth", "mistral", "reject-delete"])
        writeFileSync(join(bin, cue), "");
      const app = await startApp(folder, { language, appearance: "light", openCode });
      const { page } = app;
      const say = messagesOf(language);
      try {
        await send(page, say, "https://sample.example/jobs/7");
        await page.locator("[data-part=agent-picker]").click();
        await waitForCue(bin, "snapshot", STEP_MS);
        renameSync(join(bin, "mistral"), join(bin, "removed"));
        await page.evaluate(() => window.dispatchEvent(new Event("focus")));
        renameSync(join(bin, "hold-auth"), join(bin, "released"));
        await shown(page.getByText(say("settings.providers.openCode.signIn")));
        await page.keyboard.press("Escape");
        await shown(page.locator("[data-part=agent-popup]"), { state: "hidden" });
        const log = join(freshFolder("delete-log-" + language), "expected.log");
        renameSync(join(folder, "logs", "errors.log"), log);
        const text = readFileSync(log, "utf8");
        assert.match(text, /openCodeCleanupModels/);
        assert.doesNotMatch(text, /Delete failed/);
        assert.equal(
          await page.evaluate(async () => (await window.applycalm.getErrors())?.openCodeCleanup),
          true,
        );
        const notice = page.locator("[data-part=error-notice]");
        await shown(notice);
        await attachmentShot(page, join(shots, "delete-" + language + ".png"));
        assert.equal(await notice.getByText(say("errors.openCodeCleanup")).count(), 0);
        await shown(notice.getByText(say("errors.openCodeModelCleanup")));
      } finally {
        await app.close();
      }
    },
  );

for (const action of ["quit", "recover"] as const)
  void test(`a superseded OpenCode check can ${action}`, LIMIT, async () => {
    const folder = freshFolder(action);
    const bin = join(providerRootOf(folder), "bin");
    plantOpenCode(bin);
    writeFileSync(join(bin, "hold-auth"), "");
    writeFileSync(join(bin, "fail-held"), "");
    const app = await startApp(folder, { language: "en", appearance: "light", openCode });
    const { page } = app;
    try {
      await page.goto("applycalm://app/index.html#settings/opencode");
      await signIn(page, bin);
      // A round trip on the same bridge lets the focus requests reach main before Quit.
      await page.evaluate(() => window.applycalm.getErrors());
      if (action === "recover") {
        renameSync(join(bin, "hold-auth"), join(bin, "released"));
        const model = page.locator("[data-part=opencode-model]");
        await shown(model);
        assert.ok(await model.isEnabled());
      }
    } finally {
      await app.close();
    }
    const calls = readFileSync(join(bin, "calls"), "utf8").trim().split("\n");
    assert.equal(calls.filter((call) => call === "auth").length, action === "quit" ? 1 : 2);
    assert.equal(calls.includes("failed"), action === "recover");
  });

for (const action of ["refresh", "reload"] as const)
  void test(`Settings ${action} replaces an unfinished OpenCode check`, LIMIT, async () => {
    const folder = freshFolder(action);
    const bin = join(providerRootOf(folder), "bin");
    plantOpenCode(bin);
    writeFileSync(join(bin, "hold-auth"), "");
    const app = await startApp(folder, { language: "en", appearance: "light", openCode });
    const { page } = app;
    const say = messagesOf("en");
    try {
      await page.goto("applycalm://app/index.html#settings/opencode");
      await waitForCue(bin, "snapshot", STEP_MS);
      writeFileSync(join(bin, "mistral"), "");
      if (action === "reload") await page.reload();
      else await page.getByRole("button", { name: say("settings.providers.refresh") }).click();
      await shown(page.locator("[data-part=opencode-source]"));
      renameSync(join(bin, "hold-auth"), join(bin, "released"));
      const old = page.getByText(say("settings.providers.openCode.signIn"));
      const model = page.locator("[data-part=opencode-model]");
      await shown(old.or(model));
      assert.equal(await old.count(), 0, "Settings kept the old connection list");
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

void test("Use for applications keeps focus without saving during a check", LIMIT, async () => {
  const folder = freshFolder("use-focus");
  const bin = join(providerRootOf(folder), "bin");
  plantOpenCode(bin);
  writeFileSync(join(bin, "connected"), "");
  const app = await startApp(folder, { language: "en", appearance: "light" });
  const { page } = app;
  const direct = messagesOf("en")("settings.providers.openCode.direct");
  try {
    await page.goto("applycalm://app/index.html#settings/opencode");
    await page.locator("[data-part=opencode-source]").click();
    await page.getByRole("option").filter({ hasText: direct }).click();
    await page.locator("[data-part=opencode-model]").click();
    await page.getByRole("option").filter({ hasText: "OpenAI / Sample" }).click();
    const use = page.locator("[data-part=opencode-use] button");
    await shown(use);
    await use.focus();
    writeFileSync(join(bin, "hold-version"), "");
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await waitForCue(bin, "checking-version", STEP_MS);
    await page.keyboard.press("Enter");
    assert.ok(await use.isDisabled());
    assert.ok(await use.evaluate((button) => button.matches(":focus")));
    writeFileSync(join(bin, "version-released"), "");
    await shown(use.and(page.locator(":not([aria-disabled=true]):enabled")));
    assert.ok(await use.evaluate((button) => button.matches(":focus")));
  } finally {
    writeFileSync(join(bin, "version-released"), "");
    await app.close();
  }
});
