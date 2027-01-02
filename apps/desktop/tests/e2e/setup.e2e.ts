// The first run of a new data folder, from its first page to the first job link, in English and
// Arabic. The AI programs, the install script and the AI's answers are stand-ins (setup-steps.ts).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts setup
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { dropFiles } from "./cv-drop.ts";
import { attachmentShot, LUMEN } from "./fit-steps.ts";
import { send, shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import {
  actionsStayInView,
  aiCard,
  button,
  claudeOnOffer,
  hasTool,
  newPerson,
  onStep,
  openCard,
  startNewPerson,
  toAiStep,
} from "./setup-steps.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/setup");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const settingsOf = (folder: string): unknown =>
  JSON.parse(readFileSync(join(folder, "settings.json"), "utf8"));

interface Walk {
  readonly page: Page;
  readonly say: Say;
  readonly shot: (name: string) => Promise<void>;
}

/** Installs Claude Code in its card, signs in to it and takes it. */
async function getClaude({ page, say, shot }: Walk, vendor: string): Promise<void> {
  const name = "Claude Code";
  assert.equal(await page.locator("[data-part=ai-card]").count(), 3);
  await shot("ai-none");
  const codex = await openCard(page, "codex", say("setup.ai.chatGpt"));
  await shown(codex.getByText(say("training.note"), { exact: true }));
  await shown(codex.getByRole("button", { name: say("training.link"), exact: true }));
  await shot("ai-codex");
  const card = await openCard(page, "claude", say("setup.ai.claude"));
  await shown(card.getByText(say("setup.ai.claudePlans"), { exact: true }));
  const install = card.getByRole("group", { name: say("setup.ai.installTitle", { name }) });
  await shown(install.getByText(say("setup.ai.installHelp"), { exact: true }));
  await shot("ai-install");
  await actionsStayInView(page, say);
  await shot("ai-small");
  await setPageSize(page, { width: 1280, height: 800 });
  const ready = card.getByRole("button", { name: say("settings.providers.status.ready") });
  assert.equal(await ready.count(), 0);
  await card.getByRole("button", { name: say("settings.providers.install"), exact: true }).click();
  const signedOut = say("settings.providers.tool.signedOut", { name });
  await shown(card.getByText(signedOut), { timeout: STEP_MS });
  await card.getByRole("button", { name: say("settings.providers.signIn"), exact: true }).click();
  const site = "\u2068claude.com\u2069";
  // On Windows Claude Code opens its page itself, and tells nobody where that is.
  const waits =
    process.platform === "win32"
      ? say("settings.providers.tool.starting", { name })
      : say("settings.providers.tool.waiting", { site });
  await shown(card.getByText(waits), { timeout: STEP_MS });
  await shot("ai-waiting");
  writeFileSync(join(vendor, "let-in"), "");
  const use = button(page, say("setup.ai.use", { name }));
  await shown(use, { timeout: STEP_MS });
  await shown(ready);
  await shot("ai-ready");
  await use.click();
}

/** Drops two CVs, reads what the AI found in them and saves it. */
async function addCvs({ page, say, shot }: Walk, language: "en" | "ar"): Promise<void> {
  await onStep(page, "setup/cvs", say("setup.cvs.title"));
  await shot("cvs");
  await dropFiles(page, ["maps.pdf", "support.pdf"]);
  await shown(page.getByText(say("import.read"), { exact: true }).first(), { timeout: STEP_MS });
  await shot("cvs-files");
  await button(page, say("import.find")).click();
  const found = page.getByRole("heading", { name: new RegExp(LUMEN[language].org, "u") });
  await shown(found.first(), { timeout: STEP_MS });
  await shot("cvs-found");
  await button(page, say("import.save")).click();
}

/** How far the page reaches past the window, which then has a second scrollbar beside the step's. */
const pastWindow = () => document.documentElement.scrollHeight - innerHeight;

for (const language of ["en", "ar"] as const)
  void test(
    `a new person goes from the first page to a job link in ${language}`,
    LIMIT,
    async () => {
      const folder = newPerson(`setup-${language}`, language);
      const vendor = claudeOnOffer(folder);
      const app = await startNewPerson(folder, language);
      const { page } = app;
      const say = messagesOf(language);
      const shot = (name: string) => attachmentShot(page, join(shots, `${language}-${name}.png`));
      const walk = { page, say, shot };
      try {
        await page.evaluate(
          (dark) => window.applycalm.changeSettings({ appearance: dark ? "dark" : "light" }),
          language === "ar",
        );
        await onStep(page, "setup", say("setup.welcome.title"));
        assert.equal(await page.getByText(say("training.note"), { exact: true }).count(), 0);
        await shot("welcome");
        await toAiStep(page, say);
        await getClaude(walk, vendor);
        await addCvs(walk, language);
        await onStep(page, "setup/preferences", say("setup.preferences.title"));
        const place = page.getByRole("textbox", { name: say("profile.place"), exact: true });
        await shown(place);
        await shot("preferences");
        await place.fill("Lisbon");
        const roles = page.getByRole("textbox", { name: say("preferences.roles"), exact: true });
        await roles.fill("Cartographer");
        await page.getByRole("textbox", { name: say("preferences.low"), exact: true }).fill("4x");
        await button(page, say("setup.preferences.finish")).click();
        await shown(page.getByText(say("preferences.currencyMissing")));
        await shot("preferences-problem");
        assert.equal(await page.evaluate(pastWindow), 0);
        await page.getByRole("textbox", { name: say("preferences.low"), exact: true }).fill("");
        await button(page, say("setup.preferences.finish")).click();
        await shown(page.locator('[data-screen="workspace"]'), { timeout: STEP_MS });
        await shot("workspace");
        const profile = await page.evaluate(() => window.applycalm.getProfile());
        assert.equal(profile.contact?.place, "Lisbon");
        assert.deepEqual(profile.preferences?.roles, ["Cartographer"]);
        assert.equal(profile.jobs[0]?.company, LUMEN[language].org);
        await send(page, say, "https://sample.example/jobs/7");
        await shown(page.getByText("I opened the posting."), { timeout: STEP_MS });
        assert.notEqual(shownId(page), "");
        await shot("job");
        assert.equal(Object.hasOwn(Object(settingsOf(folder)), "setup"), false);
      } finally {
        await app.close();
      }
      const again = await startApp(folder);
      try {
        await shown(again.page.locator('[data-screen^="workspace"]'), { timeout: STEP_MS });
      } finally {
        await again.close();
      }
    },
  );

void test(`the program a person signed in to is chosen in ar`, LIMIT, async () => {
  const folder = newPerson(`setup-have-ar`, "ar");
  hasTool(folder, "claude", true);
  hasTool(folder, "grok", false);
  const appearance = "light";
  const app = await startApp(folder, { language: "ar", appearance, setup: "ai" });
  const { page } = app;
  const say = messagesOf("ar");
  try {
    await setPageSize(page, { width: 1280, height: 800 });
    await onStep(page, "setup/ai", say("setup.ai.title"));
    const use = button(page, say("setup.ai.use", { name: "Claude Code" }));
    await shown(use, { timeout: STEP_MS });
    await shown(aiCard(page, "claude").and(page.locator("[data-open]")));
    await attachmentShot(page, join(shots, `ar-have.png`));
    const free = await openCard(page, "antigravity", say("setup.ai.free"));
    await shown(free.getByText(say("setup.ai.geminiAccount"), { exact: true }));
    await attachmentShot(page, join(shots, `ar-free.png`));
    assert.equal(await use.count(), 0);
    await openCard(page, "claude", "Claude Code");
    await use.click();
    await onStep(page, "setup/cvs", say("setup.cvs.title"));
    const settings = await page.evaluate(() => window.applycalm.changeSettings({}));
    assert.match(settings.cliModel ?? "", /^claude\//u);
    assert.equal(settings.setup, "cvs");
  } finally {
    await app.close();
  }
});

void test("each step can be skipped, left and opened again from Settings", LIMIT, async () => {
  const say = messagesOf("en");
  const folder = newPerson("setup-skip", "en");
  const app = await startApp(folder, { language: "en", appearance: "light", setup: "welcome" });
  const { page } = app;
  try {
    await toAiStep(page, say);
    await button(page, say("setup.skip")).click();
    await onStep(page, "setup/cvs", say("setup.cvs.title"));
    const title = page.getByRole("heading", { name: say("setup.cvs.title") });
    assert.equal(await title.evaluate((heading) => heading === document.activeElement), true);
    await button(page, say("setup.skip")).click();
    await onStep(page, "setup/preferences", say("setup.preferences.title"));
    await button(page, say("setup.leave")).click();
    await shown(page.locator('[data-screen="workspace"]'), { timeout: STEP_MS });
    await page.goto("applycalm://app/index.html#settings/general");
    await shown(page.locator("[data-part=setup]"));
    await attachmentShot(page, join(shots, "en-settings.png"));
    await page.getByRole("link", { name: say("setup.open"), exact: true }).click();
    await onStep(page, "setup", say("setup.welcome.title"));
    // The person has finished once, so the app does not open on these pages again.
    await button(page, say("setup.welcome.next")).click();
    await onStep(page, "setup/ai", say("setup.ai.title"));
    const settings = await page.evaluate(() => window.applycalm.changeSettings({}));
    assert.equal(settings.setup, undefined);
    await button(page, say("setup.close")).click();
    await shown(page.locator('[data-screen="workspace"]'), { timeout: STEP_MS });
  } finally {
    await app.close();
  }
});

/** Starts on the AI step with Claude Code signed in, does `leave` and starts again. */
async function leftFromAi(name: string, leave: (page: Page, say: Say) => Promise<void>) {
  const say = messagesOf("en");
  const folder = newPerson(name, "en");
  hasTool(folder, "claude", true);
  const app = await startApp(folder, { language: "en", appearance: "light", setup: "ai" });
  try {
    await setPageSize(app.page, { width: 1280, height: 800 });
    const use = button(app.page, say("setup.ai.use", { name: "Claude Code" }));
    await shown(use, { timeout: STEP_MS });
    await leave(app.page, say);
    // The app writes its settings before it answers, in the order it was asked.
    await app.page.evaluate(() => window.applycalm.changeSettings({}));
    assert.equal(Object.hasOwn(Object(settingsOf(folder)), "setup"), false);
  } finally {
    await app.close();
  }
  const again = await startApp(folder);
  try {
    await shown(again.page.locator('[data-screen^="workspace"]'), { timeout: STEP_MS });
  } finally {
    await again.close();
  }
}

void test("Skip set-up holds while the AI a person took is still being saved", LIMIT, () =>
  leftFromAi("setup-skip-late", async (page, say) => {
    const names = [say("setup.ai.use", { name: "Claude Code" }), say("setup.leave")];
    // Both presses come before the page can answer the first.
    await page.evaluate((wanted) => {
      const all = [...document.querySelectorAll("button")];
      for (const name of wanted) all.find((one) => one.textContent.trim() === name)?.click();
    }, names);
    await shown(page.locator('[data-screen="workspace"]'), { timeout: STEP_MS });
    const settings = await page.evaluate(() => window.applycalm.changeSettings({}));
    assert.match(settings.cliModel ?? "", /^claude\//u);
    await shown(page.locator('[data-screen="workspace"]'));
  }),
);

void test("the set-up a person leaves by the sidebar does not come back", LIMIT, () =>
  leftFromAi("setup-sidebar", async (page, say) => {
    // Settings opens over the set-up and leaves it where it is.
    await page.getByRole("link", { name: say("frame.settings"), exact: true }).click();
    await shown(page.getByRole("dialog", { name: say("frame.settings") }));
    const during = await page.evaluate(() => window.applycalm.changeSettings({}));
    assert.equal(during.setup, "ai");
    await page.keyboard.press("Escape");
    await onStep(page, "setup/ai", say("setup.ai.title"));
    await page.getByRole("link", { name: say("frame.profile"), exact: true }).click();
    await shown(page.locator('[data-screen="profile"]'), { timeout: STEP_MS });
  }),
);

void test("the app never came to the front while the tests ran", neverInFront);
