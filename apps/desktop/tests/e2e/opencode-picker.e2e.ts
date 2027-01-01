import assert from "node:assert/strict";
import {
  chmodSync,
  realpathSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { plantOpenCode } from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { plantPi } from "../../../../packages/harness-bridge/tests/pi/installation.ts";
import {
  freshFolder,
  LIMIT,
  providerRootOf,
  setPageSize,
  shown,
  shownAt,
  startApp,
  watchFront,
} from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { send, shownId } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { goTo } from "./sign-steps.ts";

after(watchFront());
const shots = join(import.meta.dirname, "../../dist/e2e/opencode-picker");
mkdirSync(shots, { recursive: true });
const openCode = { source: "direct", model: "openai/sample" } as const;
const alternate = "mistral/example";
/** What Settings keeps once the person picked `alternate`, as new applications start with it. */
const picked = { ...openCode, model: alternate };
const link = "https://sample.example/jobs/7";
const otherLink = "https://sample.example/jobs/8";

const savedChoice = (page: Page) =>
  page.evaluate(async () => (await window.applycalm.getSettings()).settings.openCode);

function connected(name: string) {
  const folder = freshFolder(name);
  const bin = join(providerRootOf(folder), "bin");
  plantOpenCode(bin);
  writeFileSync(join(bin, "connected"), "");
  writeFileSync(join(bin, "mistral"), "");
  return { folder, bin };
}

void test(
  "in ar, a second direct model of OpenCode is picked and kept for new applications",
  LIMIT,
  async () => {
    const { folder, bin } = connected("opencode-picker-ar");
    const say = messagesOf("ar");
    const app = await startApp(folder, { language: "ar", appearance: "dark", openCode });
    const { page } = app;
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      await send(page, say, link);
      const trigger = page.locator("[data-part=agent-picker]");
      await shown(trigger.filter({ hasText: openCode.model }));
      await trigger.click();
      const popup = page.locator("[data-part=agent-popup]");
      const options = popup.getByRole("option");
      await shown(options.filter({ hasText: alternate }));
      await attachmentShot(page, join(shots, "ar-picker.png"));
      assert.equal(await options.filter({ hasText: alternate }).count(), 1);
      assert.equal(await options.filter({ hasText: "-free" }).count(), 0);
      const providers = new Intl.ListFormat("ar", { type: "disjunction" }).format([
        "openai",
        "mistral",
      ]);
      const notice = say("settings.providers.openCode.sharing", { providers });
      assert.ok(!notice.includes("\u2066" + providers + "\u2069"));
      await shown(popup.getByText(notice));
      assert.ok(
        (
          await options.filter({ hasText: alternate }).locator("bdi").getAttribute("title")
        )?.includes(alternate),
      );
      await popup.getByRole("combobox").fill("Harbour");
      assert.equal(await options.count(), 1);
      await popup
        .getByRole("button", { name: say("composer.favorite", { model: alternate }) })
        .click();
      await options.filter({ hasText: alternate }).click();
      await shown(trigger.filter({ hasText: alternate }));
      await page.reload();
      await shown(trigger.filter({ hasText: alternate }));
      await trigger.click();
      await shown(options.filter({ hasText: alternate }));
      assert.equal(await options.count(), 1);
      await shown(popup.getByText(say("composer.checkingModels")), { state: "hidden" });
      await attachmentShot(page, join(shots, "ar-star.png"));
      const agent = await page.evaluate(
        async (id) => (await window.applycalm.getJob(id)).agent,
        shownId(page),
      );
      assert.equal(agent.openCode, true);
      assert.equal(agent.model, alternate);
      assert.equal(agent.effort, null);
      assert.deepEqual(await savedChoice(page), picked);
      assert.ok(!readFileSync(join(bin, "calls"), "utf8").includes("session/prompt"));
    } finally {
      await app.close();
    }
  },
);

void test(
  "Pi and OpenCode catalogs can load at the same time without sharing model permissions",
  LIMIT,
  async () => {
    const { folder, bin } = connected("opencode-plus-pi");
    plantPi(bin);
    const app = await startApp(
      folder,
      { language: "en", appearance: "light", openCode },
      { OPENAI_API_KEY: "synthetic" },
    );
    const { page } = app;
    try {
      await send(page, messagesOf("en"), link);
      await shown(page.locator("[data-part=agent-picker]"));
      const result = await page.evaluate(async (application) => {
        const [pi, direct] = await Promise.all([
          window.applycalm.getPiModels(),
          window.applycalm.getOpenCodeModels("direct"),
        ]);
        await window.applycalm.pickJobAgent({
          application,
          openCode: true,
          model: "mistral/example",
        });
        await window.applycalm.changeSettings({ piModel: "openai/sample" });
        await window.applycalm.pickJobAgent({ application, pi: true, model: "mistral/example" });
        return { pi: pi.map((model) => model.id), direct: direct.map((model) => model.id) };
      }, shownId(page));
      assert.deepEqual(result, { pi: ["openai/sample"], direct: [openCode.model, alternate] });
      const log = join(freshFolder("oc-pi-errors"), "expected.log");
      renameSync(join(folder, "logs", "errors.log"), log);
      assert.match(readFileSync(log, "utf8"), / jobAction\n/);
      await page.reload();
      const trigger = page.locator("[data-part=agent-picker]");
      await shown(trigger.filter({ hasText: alternate }));
      await trigger.click();
      const popup = page.locator("[data-part=agent-popup]");
      await shown(popup.getByRole("option").filter({ hasText: alternate }));
      await shown(popup.getByRole("option").filter({ hasText: openCode.model }).nth(1));
      assert.equal(await popup.getByRole("option").filter({ hasText: alternate }).count(), 1);
    } finally {
      await app.close();
    }
  },
);

void test(
  "OpenCode rejects free, unlisted and mixed job picks, and a level the model lacks",
  LIMIT,
  async () => {
    const { folder } = connected("opencode-picker-invalid");
    const app = await startApp(folder, { language: "en", appearance: "light", openCode });
    const { page } = app;
    try {
      await send(page, messagesOf("en"), link);
      await shown(page.locator("[data-part=agent-picker]"));
      const agent = await page.evaluate(async (application) => {
        await window.applycalm.getOpenCodeModels("direct");
        await window.applycalm.getOpenCodeModels("free");
        for (const model of ["opencode/hy4-flash-free", "openai/unknown"])
          await window.applycalm.pickJobAgent({ application, openCode: true, model });
        const sample = { application, openCode: true, model: "openai/sample" } as const;
        await window.applycalm.pickJobAgent({ ...sample, effort: "max" });
        await window.applycalm.pickJobAgent({ ...sample, serviceTier: "fast" });
        return (await window.applycalm.getJob(application)).agent;
      }, shownId(page));
      const log = join(freshFolder("oc-errors"), "expected.log");
      renameSync(join(folder, "logs", "errors.log"), log);
      assert.equal(readFileSync(log, "utf8").match(/ jobAction\n/g)?.length, 4);
      assert.equal(agent.model, openCode.model);
      assert.equal(agent.effort, null);
    } finally {
      await app.close();
    }
  },
);

void test("returning from OpenCode sign-in refreshes the job picker", LIMIT, async () => {
  const folder = freshFolder("oc-login");
  const bin = join(providerRootOf(folder), "bin");
  plantOpenCode(bin);
  const say = messagesOf("en");
  const app = await startApp(folder, { language: "en", appearance: "light", openCode });
  const { page } = app;
  try {
    await send(page, say, link);
    await page.locator("[data-part=agent-picker]").click();
    const popup = page.locator("[data-part=agent-popup]");
    await shown(popup.getByRole("option").filter({ hasText: openCode.model }));
    const instruction = popup.getByText(say("settings.providers.openCode.signIn"));
    await shown(instruction);
    assert.equal(await popup.getByRole("status").count(), 1);
    assert.equal(await instruction.count(), 1);
    writeFileSync(join(bin, "mistral"), "");
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await shown(popup.getByRole("option").filter({ hasText: alternate }));
    assert.equal(await instruction.count(), 0);
    assert.equal(await popup.getByRole("status").count(), 1);
  } finally {
    await app.close();
  }
});

void test(
  "a saved OpenCode model needs one eligible connection when the catalog answers",
  LIMIT,
  async () => {
    const { folder, bin } = connected("oc-ambiguous");
    const app = await startApp(folder, { language: "en", appearance: "light", openCode });
    const { page } = app;
    const say = messagesOf("en");
    try {
      await send(page, say, link);
      const trigger = page.locator("[data-part=agent-picker]");
      await trigger.click();
      const popup = page.locator("[data-part=agent-popup]");
      const option = (model: string) => popup.getByRole("option").filter({ hasText: model });
      await option(alternate).click();
      await shown(trigger.filter({ hasText: alternate }));
      // The next application picks the first model again, so that one is saved and this job has the
      // other.
      const first = shownId(page);
      await goTo(page, "#workspace");
      await send(page, say, otherLink);
      await shownAt(page, /#workspace\/\d+$/u);
      await trigger.click();
      await option(openCode.model).click();
      await shown(trigger.filter({ hasText: openCode.model }));
      assert.deepEqual(await savedChoice(page), openCode);
      await goTo(page, `#workspace/${first}`);
      await shown(trigger.filter({ hasText: alternate }));
      await trigger.click();
      await shown(option(openCode.model).and(popup.locator(":not([aria-disabled=true])")));
      writeFileSync(join(bin, "duplicate"), "");
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await shown(
        popup.locator("[role=option][aria-disabled=true]").filter({ hasText: openCode.model }),
        { timeout: 5000 },
      );
      await shown(popup.getByText(say("settings.providers.openCode.unavailable")));
      assert.equal(await option(openCode.model).isDisabled(), true);
      assert.equal(await option(alternate).isEnabled(), true);
      const agent = await page.evaluate(async (application) => {
        await window.applycalm.pickJobAgent({
          application,
          openCode: true,
          model: "openai/sample",
        });
        return (await window.applycalm.getJob(application)).agent;
      }, shownId(page));
      assert.equal(agent.model, alternate);
      const log = join(freshFolder("oc-duplicate-errors"), "expected.log");
      renameSync(join(folder, "logs", "errors.log"), log);
      assert.match(readFileSync(log, "utf8"), / jobAction\n/);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a failed refresh keeps the last OpenCode list visible but blocks a new choice",
  LIMIT,
  async () => {
    const { folder, bin } = connected("oc-cache");
    const app = await startApp(folder, { language: "en", appearance: "light", openCode });
    const { page } = app;
    const say = messagesOf("en");
    try {
      await send(page, say, link);
      const trigger = page.locator("[data-part=agent-picker]");
      await trigger.click();
      const popup = page.locator("[data-part=agent-popup]");
      await popup
        .getByRole("button", { name: say("composer.favorite", { model: alternate }) })
        .click();
      await page.keyboard.press("Escape");
      await shown(popup, { state: "hidden" });
      renameSync(join(bin, "opencode"), join(bin, "removed"));
      await trigger.click();
      await shown(popup.getByText(say("settings.providers.openCode.failed")));
      const saved = popup.getByRole("option").filter({ hasText: alternate });
      assert.equal(await saved.count(), 1);
      assert.equal(await saved.isDisabled(), true);
      const agent = await page.evaluate(async (application) => {
        await window.applycalm.pickJobAgent({
          application,
          openCode: true,
          model: "mistral/example",
        });
        return (await window.applycalm.getJob(application)).agent;
      }, shownId(page));
      assert.equal(agent.model, openCode.model);
      const log = join(freshFolder("oc-stale-errors"), "expected.log");
      renameSync(join(folder, "logs", "errors.log"), log);
      assert.match(readFileSync(log, "utf8"), / jobAction\n/);
    } finally {
      await app.close();
    }
  },
);

void test("a failed OpenCode list leaves Codex folder recovery visible", LIMIT, async () => {
  const id = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
  const home = realpathSync(freshFolder("oc-codex-home"));
  const app = await startApp(freshFolder("oc-both-failed"), {
    language: "en",
    appearance: "light",
    openCode,
    codexAccounts: [{ id, name: "Side", home }],
  });
  const { page } = app;
  const say = messagesOf("en");
  try {
    chmodSync(home, 0o777);
    await send(page, say, link);
    await page.locator("[data-part=agent-picker]").click();
    const popup = page.locator("[data-part=agent-popup]");
    await popup.getByRole("option", { name: "Side", exact: true }).click();
    await shown(page.locator("[data-part=agent-picker]").filter({ hasText: "Side" }));
    await shown(popup.getByText(say("settings.providers.openCode.failed")));
    await shown(popup.getByText(say("composer.homeChanged")), { timeout: 5000 });
    assert.equal(await popup.getByText(say("settings.providers.openCode.failed")).count(), 1);
  } finally {
    chmodSync(home, 0o700);
    await app.close();
  }
});

void test("overlapping OpenCode reads share one session and delete it", LIMIT, async () => {
  const { folder, bin } = connected("oc-overlap");
  const app = await startApp(folder, { language: "en", appearance: "light", openCode });
  try {
    const lists = await app.page.evaluate(() =>
      Promise.all([
        window.applycalm.getOpenCodeModels("direct"),
        window.applycalm.getOpenCodeModels("direct"),
      ]),
    );
    assert.deepEqual(lists[0], lists[1]);
    const ids = [openCode.model, alternate];
    assert.deepEqual(
      lists.map((models) => models.map(({ id }) => id)),
      [ids, ids],
    );
    const calls = readFileSync(join(bin, "calls"), "utf8");
    assert.equal(calls.match(/session\/new/g)?.length, 1);
    assert.equal(calls.match(/session\/delete/g)?.length, 1);
  } finally {
    await app.close();
  }
});

void test(
  "a retry reaches OpenCode only when the session matches the job's pick",
  LIMIT,
  async () => {
    const { folder, bin } = connected("oc-dispatch");
    writeFileSync(join(bin, "reply-mistral"), "");
    const app = await startApp(
      folder,
      { language: "en", appearance: "light", openCode },
      { APPLYCALM_FAKE_HARNESS: "" },
    );
    const say = messagesOf("en");
    const { page } = app;
    const calls = () => readFileSync(join(bin, "calls"), "utf8");
    try {
      await send(page, say, link);
      await shown(page.getByText(say("run.ended.openCodeFailed")));
      assert.ok(!calls().includes("session/prompt"));
      const trigger = page.locator("[data-part=agent-picker]");
      await trigger.click();
      await page
        .locator("[data-part=agent-popup]")
        .getByRole("option")
        .filter({ hasText: alternate })
        .click();
      await shown(trigger.filter({ hasText: alternate }));
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: say("run.tryAgain") }).click();
      await shown(page.getByText("Second reply"));
      assert.equal(calls().match(/session\/prompt/g)?.length, 1);
      assert.deepEqual(await savedChoice(page), picked);
    } finally {
      await app.close();
    }
  },
);
