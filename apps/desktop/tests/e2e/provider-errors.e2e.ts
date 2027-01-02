import assert from "node:assert/strict";
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { KEY_CODEX } from "../key-codex-program.ts";
import { plantPi } from "../../../../packages/harness-bridge/tests/pi/installation.ts";
import { freshFolder, LIMIT, providerRootOf, shown, startApp, watchFront } from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { send, shownId } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

after(watchFront());
const link = "https://sample.example/jobs/7";
const shots = join(import.meta.dirname, "../../dist/e2e/provider-errors");
mkdirSync(shots, { recursive: true });

void test(
  "a rejected Pi catalog cannot restore an old effort on the configured model",
  LIMIT,
  async () => {
    const folder = freshFolder("pi-old-level");
    const program = plantPi(join(providerRootOf(folder), "bin"));
    const piModel = "openai/sample";
    const app = await startApp(
      folder,
      { language: "en", appearance: "light", piModel, piEffort: "high" },
      { OPENAI_API_KEY: "synthetic", MISTRAL_API_KEY: "synthetic" },
    );
    const { page } = app;
    try {
      await send(page, messagesOf("en"), link);
      const id = shownId(page);
      const models = await page.evaluate(() => window.applycalm.getPiModels());
      assert.ok(models.find(({ id: name }) => name === piModel)?.reasoningEfforts.includes("high"));
      assert.ok(
        await page.evaluate(
          (application) => window.applycalm.pickJobAgent({ application, account: null }),
          id,
        ),
      );
      // The pick of Codex above also made it the usual agent, so the configured model goes back.
      const configured = await page.evaluate(
        (model) => window.applycalm.changeSettings({ piModel: model, piEffort: "high" }),
        piModel,
      );
      assert.deepEqual([configured.piModel, configured.piEffort], [piModel, "high"]);
      writeFileSync(program + ".ts.retired", "");
      await assert.rejects(page.evaluate(() => window.applycalm.getPiModels()));
      const result = await page.evaluate(
        async ({ application, model }) => {
          const kept = await window.applycalm.pickJobAgent({ application, pi: true, model });
          return { kept, agent: (await window.applycalm.getJob(application)).agent };
        },
        { application: id, model: piModel },
      );
      assert.ok(result.kept);
      assert.equal(result.agent.model, piModel);
      assert.equal(result.agent.effort, null);
    } finally {
      await app.close();
    }
  },
);

void test("a refused Codex identifier explains the failed save in ar", LIMIT, async () => {
  const home = realpathSync(freshFolder("long-home-ar"));
  writeFileSync(join(home, "test-login"), "apiKey");
  writeFileSync(
    join(home, "test-models"),
    JSON.stringify([
      { model: "plain", displayName: "Plain", isDefault: true },
      { model: "x".repeat(201), displayName: "Long", isDefault: false },
    ]),
  );
  const app = await startApp(
    freshFolder("long-job-ar"),
    {
      language: "ar",
      appearance: "light",
      codexPath: KEY_CODEX,
    },
    { CODEX_HOME: home },
  );
  const { page } = app;
  const say = messagesOf("ar");
  try {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await send(page, say, link);
    await page.locator("[data-part=agent-picker]").click();
    const menu = page.locator("[data-part=agent-popup]");
    await menu.getByRole("option").filter({ hasText: "Long" }).click();
    await shown(menu.getByText(say("settings.saveFailed")), { timeout: 4000 });
    await attachmentShot(page, join(shots, "ar-pick.png"));
    assert.deepEqual(errors, []);
    assert.equal(
      await page.evaluate(
        async (id) => (await window.applycalm.getJob(id)).agent.model,
        shownId(page),
      ),
      null,
    );
  } finally {
    await app.close();
  }
});
