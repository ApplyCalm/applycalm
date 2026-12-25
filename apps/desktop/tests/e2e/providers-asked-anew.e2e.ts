// What the last checks said shows at once, and no sign-in or install acts on it: Check again asks each
// tool for its models, a cut-short read is no failure, and an account waits for this visit's answer.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, shown, startApp, watchFront } from "./app.ts";
import {
  comeBack,
  computer,
  fails,
  type HeldTool,
  hold,
  open,
  release,
  remove,
  restore,
  timesAsked,
  until,
} from "./held-tools.ts";
import { send } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { detailOf, plant, rowOf } from "./provider-steps.ts";
import { aiCard, button, onStep } from "./setup-steps.ts";

after(watchFront());
const say = messagesOf("en");
const look = { language: "en", appearance: "light" } as const;
const now = say("settings.providers.checkedNow");
const updating = say("settings.providers.updating");

/** Shows `tool`'s page, and answers its control for the model. */
async function pageOf(page: Page, tool: HeldTool) {
  await page.evaluate((id) => {
    location.hash = `settings/${id}`;
  }, tool);
  const detail = detailOf(page);
  if (tool === "opencode") {
    await detail.locator("[data-part=opencode-source]").click();
    await page
      .getByRole("option", { name: say("settings.providers.openCode.direct"), exact: true })
      .click();
  }
  const part = tool === "pi" || tool === "opencode" ? `${tool}-model` : "cli-model";
  return detail.locator(`[data-part=${part}]`);
}

const again = (page: Page) =>
  page.getByRole("button", { name: say("settings.providers.refresh") }).click();

void test("Check again asks the open tool for its models anew", LIMIT, async () => {
  const made = computer("anew-models");
  const app = await open(made, look);
  const { page } = app;
  try {
    for (const tool of ["antigravity", "grok", "kiro", "claude", "pi", "opencode"] as const) {
      const model = await pageOf(page, tool);
      await shown(model.and(page.locator(":enabled")));
      await shown(page.getByText(now));
      const before = timesAsked(made, tool, "models");
      await again(page);
      await until(`${tool} asked again`, () => timesAsked(made, tool, "models") > before);
      await shown(page.getByText(now));
    }
  } finally {
    await app.close();
  }
});

/** Notes whether the page ever says `words`. */
const watchFor = (page: Page, words: string) =>
  page.evaluate((said) => {
    const read = () => {
      if (document.body.innerText.includes(said)) Object.assign(window, { saidIt: true });
    };
    read();
    new MutationObserver(read).observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }, words);
const saidIt = (page: Page) => page.evaluate(() => Reflect.get(window, "saidIt") === true);

void test("a read of Pi's models that a check cuts short is asked again", LIMIT, async () => {
  const made = computer("anew-pi");
  const first = await open(made, look);
  try {
    await shown((await pageOf(first.page, "pi")).and(first.page.locator(":enabled")));
    await shown(first.page.getByText(now));
  } finally {
    await first.close();
  }
  const app = await open(made, look);
  const { page } = app;
  try {
    await watchFor(page, say("settings.providers.pi.failed"));
    // Pi was found last time, so its page asks for the models before the check of every tool.
    const model = await pageOf(page, "pi");
    await shown(page.getByText(now));
    await shown(model.and(page.locator(":enabled")));
    hold(made, "pi", "models");
    const before = timesAsked(made, "pi", "models");
    await comeBack(page);
    await until("Pi asked", () => timesAsked(made, "pi", "models") > before);
    await again(page);
    release(made, "pi", "models");
    await shown(page.getByText(now));
    await model.click();
    await shown(page.getByRole("option").filter({ hasText: "Scripted" }));
    assert.equal(await saidIt(page), false);
  } finally {
    await app.close();
  }
});

void test("the set-up waits for a tool someone may have signed out of", LIMIT, async () => {
  const made = computer("anew-setup");
  const first = await open(made, look);
  try {
    await shown(await pageOf(first.page, "claude"));
    await shown(first.page.getByText(now));
  } finally {
    await first.close();
  }
  // In Claude Code's own program, between the two starts.
  writeFileSync(join(made.real, "claude-signed-out"), "");
  hold(made, "claude", "models");
  const app = await open(made, look, { cliModel: "claude/opus", setup: "ai" });
  const { page } = app;
  try {
    await setPageSize(page, { width: 1280, height: 800 });
    await onStep(page, "setup/ai", say("setup.ai.title"));
    const card = aiCard(page, "claude");
    await shown(card.getByText(say("settings.providers.status.checking"), { exact: true }));
    const use = button(page, say("setup.ai.use", { name: "Claude Code" }));
    assert.equal(await use.count(), 0);
    release(made, "claude", "models");
    await shown(card.getByText(say("settings.providers.status.signedOut")));
    assert.equal(await use.count(), 0);
  } finally {
    await app.close();
  }
});

const accountOf = (page: Page) => detailOf(page).locator("[data-part=cli-account]");

void test("Sign in and Sign out wait for this visit's answer", LIMIT, async () => {
  const made = computer("anew-account");
  writeFileSync(join(made.real, "kiro-signed-out"), "");
  const parts = [
    ["antigravity", "signOut"],
    ["kiro", "signIn"],
  ] as const;
  const first = await open(made, look);
  try {
    for (const [tool, action] of parts) {
      await pageOf(first.page, tool);
      const name = say(`settings.providers.${action}`);
      await shown(accountOf(first.page).getByRole("button", { name, exact: true }));
    }
    await shown(first.page.getByText(now));
  } finally {
    await first.close();
  }
  for (const [tool] of parts) hold(made, tool, "models");
  const app = await open(made, look);
  const { page } = app;
  try {
    for (const [tool, action] of parts) {
      await pageOf(page, tool);
      const name = say(`settings.providers.${action}`);
      const press = accountOf(page).getByRole("button", { name, exact: true });
      await shown(press.and(page.locator("[aria-disabled=true]")));
      await press.focus();
      await page.keyboard.press("Enter");
      assert.equal(await page.getByRole("alertdialog").count(), 0);
      assert.equal(await accountOf(page).getByRole("button").count(), 1);
      release(made, tool, "models");
      await shown(press.and(page.locator("[aria-disabled=false]")));
    }
  } finally {
    await app.close();
  }
});

void test("Sign in of the agent menu waits for this visit's answer too", LIMIT, async () => {
  const made = computer("anew-menu");
  writeFileSync(join(made.real, "kiro-signed-out"), "");
  const first = await open(made, look);
  try {
    await pageOf(first.page, "kiro");
    await shown(accountOf(first.page).getByRole("button"));
    await shown(first.page.getByText(now));
  } finally {
    await first.close();
  }
  hold(made, "kiro", "models");
  const app = await open(made, look);
  const { page } = app;
  try {
    await setPageSize(page, { width: 1280, height: 800 });
    await shown(page.getByText(say("start.named")));
    await send(page, say, "https://sample.example/jobs/7");
    await page.locator("[data-part=agent-picker]").click();
    const popup = page.locator("[data-part=agent-popup]");
    const name = say("settings.providers.names.kiro");
    await popup.getByRole("button", { name, exact: true }).click();
    const part = popup.locator("[data-part=tool-sign-in]");
    const press = part.getByRole("button", { name: say("settings.providers.signIn"), exact: true });
    await shown(press.and(page.locator("[aria-disabled=true]")));
    await press.focus();
    await page.keyboard.press("Enter");
    assert.equal(await part.getByRole("button").count(), 1);
    release(made, "kiro", "models");
    await shown(press.and(page.locator("[aria-disabled=false]")));
  } finally {
    await app.close();
  }
});

void test("Install waits for this visit's check of Codex", LIMIT, async () => {
  const folder = freshFolder("anew-install");
  const install = say("settings.providers.install");
  const first = await startApp(folder, look);
  try {
    await first.page.goto("applycalm://app/index.html#settings/codex");
    await shown(detailOf(first.page).getByRole("button", { name: install }));
    await shown(first.page.getByText(now));
  } finally {
    await first.close();
  }
  const app = await startApp(folder, look);
  const { page } = app;
  try {
    // A missing Codex is found missing at once, so the page notes each state the button had.
    await page.evaluate((name) => {
      const states: string[] = [];
      Object.assign(window, { installStates: states });
      new MutationObserver(() => {
        const buttons = document.querySelectorAll("[data-part=provider-detail] button");
        const found = [...buttons].find(({ textContent }) => textContent === name);
        const held = String(found?.getAttribute("aria-disabled"));
        if (found && held !== states.at(-1)) states.push(held);
      }).observe(document.body, { childList: true, subtree: true, attributes: true });
      location.hash = "settings/codex";
    }, install);
    await shown(page.getByText(now));
    const states = await page.evaluate((): unknown => Reflect.get(window, "installStates"));
    assert.deepEqual(states, ["true", "false"]);
  } finally {
    await app.close();
  }
});

void test("Install waits for the end of this visit's check of every tool", LIMIT, async () => {
  const made = computer("anew-missing");
  plant(join(made.bin, "curl"), "exit 1");
  remove(made, "claude");
  const first = await open(made, look);
  try {
    await first.page.goto("applycalm://app/index.html#settings/claude");
    await shown(first.page.getByText(now));
  } finally {
    await first.close();
  }
  hold(made, "grok", "version");
  const app = await open(made, look);
  const { page } = app;
  try {
    await page.goto("applycalm://app/index.html#settings/claude");
    const name = say("settings.providers.install");
    const press = detailOf(page).getByRole("button", { name, exact: true });
    await shown(press.and(page.locator("[aria-disabled=true]")));
    await press.focus();
    await page.keyboard.press("Enter");
    const cancel = say("settings.providers.cancelInstall");
    assert.equal(await detailOf(page).getByRole("button", { name: cancel }).count(), 0);
    release(made, "grok", "version");
    await shown(press.and(page.locator("[aria-disabled=false]")));
  } finally {
    await app.close();
  }
});

void test("a cancelled install says so until the next visit's own answer", LIMIT, async () => {
  const made = computer("anew-cancelled");
  plant(join(made.bin, "curl"), "while :; do sleep 0.05; done");
  remove(made, "claude");
  const app = await open(made, look);
  const { page } = app;
  try {
    await page.goto("applycalm://app/index.html#settings/claude");
    await shown(page.getByText(now));
    const detail = detailOf(page);
    await detail.getByRole("button", { name: say("settings.providers.install") }).click();
    // The installer had put a working tool in place before the person cancelled it.
    restore(made, "claude", "2.1.4");
    await detail.getByRole("button", { name: say("settings.providers.cancelInstall") }).click();
    await shown(rowOf(page, say, "claude").getByText("2.1.4"));
    await shown(page.getByText(now));
    const cancelled = detail.getByText(say("settings.providers.installCancelled"));
    await shown(cancelled);
    hold(made, "claude", "version");
    const before = timesAsked(made, "claude", "version");
    await comeBack(page);
    await until("Claude Code asked", () => timesAsked(made, "claude", "version") > before);
    await shown(page.getByText(updating));
    assert.equal(await cancelled.count(), 1);
    release(made, "claude", "version");
    await shown(cancelled, { state: "hidden" });
  } finally {
    await app.close();
  }
});

void test(
  "a return to the window says that it checks, and keeps Check again at hand",
  LIMIT,
  async () => {
    const made = computer("anew-return");
    fails(made, "opencode", "version");
    const app = await open(made, look);
    const { page } = app;
    try {
      const model = await pageOf(page, "antigravity");
      await shown(model);
      await shown(page.getByText(now));
      const error = say("settings.providers.status.error");
      const openCode = rowOf(page, say, "opencode");
      await shown(openCode.getByText(error));
      // A row that shows an old answer makes the header say that it updates.
      for (const tool of ["opencode", "grok"] as const) hold(made, tool, "version");
      await comeBack(page);
      await shown(page.getByText(updating));
      // "Not answering" may be over by now, so the row and the page say that they look.
      await shown(openCode.getByText(say("settings.providers.status.checking")));
      const refresh = page.getByRole("button", { name: say("settings.providers.refresh") });
      assert.ok(await refresh.isEnabled());
      for (const tool of ["opencode", "grok"] as const) release(made, tool, "version");
      await shown(openCode.getByText(error));
      await shown(page.getByText(now));
    } finally {
      await app.close();
    }
  },
);

void test("the keyboard goes to the page's heading when the model rows go", LIMIT, async () => {
  const made = computer("anew-focus");
  const app = await open(made, look);
  const { page } = app;
  try {
    const model = await pageOf(page, "antigravity");
    await shown(model.and(page.locator(":enabled")));
    await shown(page.getByText(now));
    await model.focus();
    remove(made, "antigravity");
    await comeBack(page);
    await shown(model, { state: "hidden" });
    await shown(detailOf(page).getByRole("heading", { level: 3 }).and(page.locator(":focus")));
  } finally {
    await app.close();
  }
});
