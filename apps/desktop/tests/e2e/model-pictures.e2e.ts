import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  startApp,
  LIMIT,
  setPageSize,
  shown,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { untilEnded } from "./fill-steps.ts";
import { appWith, FIT_TURN, IMPORT_TURN, importCvs, toFitCard } from "./fit-steps.ts";
import { firstTurnCalls, send, shownId, toldData, untilKind } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { drawnPng, holds, pick, png } from "./picture-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/e2e/model-pictures");
mkdirSync(shots, { recursive: true });
const link = forms.pageUrl("employer");
const form = forms.pageUrl("greenhouse");
const turns = [
  IMPORT_TURN,
  { calls: firstTurnCalls(form) },
  FIT_TURN,
  { calls: [], textOnly: true },
  { calls: [{ name: "ac_resume_propose_diff", arguments: { patches: [] } }] },
];

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a text-only model gets no picture and Try again keeps it`,
    LIMIT,
    async () => {
      const app = await appWith(`model-pictures-${language}`, language, turns);
      try {
        const { page, userData } = app;
        const say = messagesOf(language);
        await importCvs(page);
        const card = await toFitCard(page, say, { link, form });
        await pick(page, [png("question.png", await drawnPng(page, "?"))]);
        await holds(page, say, 1);
        await send(page, say, language === "en" ? "Read this question." : "اقرأ هذا السؤال.");
        await shown(page.locator("[data-part=pictures] img"), { timeout: STEP_MS });
        const before = toldData(userData);
        await card.getByRole("button", { name: say("fit.tailor") }).click();
        await untilEnded(page, "failed: picturesUnsupported");
        const note = page.getByText(say("run.ended.picturesUnsupported"), { exact: true });
        await shown(note);
        assert.deepEqual(toldData(userData), before);
        const retry = page.getByRole("button", { name: say("run.tryAgain") });
        await shown(retry);
        const feed = page.locator("[data-part=feed]");
        await feed.evaluate((box) => {
          box.scrollTop = box.scrollHeight;
        });
        await shown(retry);
        await page.screenshot({ path: join(shots, `${language}.png`) });
        await setPageSize(page, { width: 960, height: 640 });
        // The feed ends with the message no turn read yet, so the person scrolls back to the button.
        await retry.evaluate((button) => {
          button.scrollIntoView({ block: "end" });
        });
        await shown(retry);
        const area = await feed.boundingBox();
        const message = await note.boundingBox();
        const button = await retry.boundingBox();
        assert.ok(area && message && button);
        assert.ok(message.y >= area.y && button.y + button.height <= area.y + area.height);
        await retry.click();
        await untilKind(page, "tailor");
        assert.match(toldData(userData).at(-1) ?? "", /question\.png/);
      } finally {
        await app.close();
      }
    },
  );
}

for (const language of ["en", "ar"] as const) {
  void test(`in ${language}, Pi explains where to find a model for pictures`, LIMIT, async () => {
    const folder = freshFolder("pi-pictures-" + language);
    writeFileSync(fakeHarnessFile(folder), JSON.stringify({ turns }));
    const app = await startApp(folder, { language, appearance: "light", piModel: "openai/sample" });
    const { page } = app;
    const say = messagesOf(language);
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      await importCvs(page);
      const card = await toFitCard(page, say, { link, form });
      await pick(page, [png("question.png", await drawnPng(page, "?"))]);
      await holds(page, say, 1);
      await send(page, say, language === "en" ? "Read this question." : "اقرأ هذا السؤال.");
      await shown(page.locator("[data-part=pictures] img"));
      await card.getByRole("button", { name: say("fit.tailor") }).click();
      await untilEnded(page, "failed: picturesUnsupported");
      const retry = page.getByRole("button", { name: say("run.tryAgain") });
      await shown(retry);
      await page.locator("[data-part=feed]").evaluate((box) => {
        box.scrollTop = box.scrollHeight;
      });
      await page.screenshot({ path: join(shots, language + "-pi.png") });
      assert.equal(
        await page.getByText(say("run.ended.picturesUnsupported"), { exact: true }).count(),
        0,
      );
      await shown(page.getByText(say("run.ended.piPictures"), { exact: true }));
      await page.evaluate(async (application) => {
        await window.applycalm.pickJobAgent({ application, pi: true, model: "openai/sample" });
        await window.applycalm.changeSettings({ piModel: "openai/vision" });
      }, shownId(page));
      await page.reload();
      const picker = page.locator("[data-part=agent-picker]");
      await shown(picker.filter({ hasText: "openai/sample" }));
      await picker.click();
      const vision = page.getByRole("option").filter({ hasText: "openai/vision" });
      await shown(vision);
      await vision.click();
      await shown(picker.filter({ hasText: "openai/vision" }));
      await page.keyboard.press("Escape");
      await retry.click();
      await untilKind(page, "tailor");
      assert.match(toldData(folder).at(-1) ?? "", /question\.png/);
    } finally {
      await app.close();
    }
  });
}

void test("the app never came to the front while the tests ran", neverInFront);
