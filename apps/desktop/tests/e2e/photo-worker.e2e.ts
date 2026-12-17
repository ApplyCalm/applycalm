import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createServer } from "vite";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  shown,
  startDevApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { FIT_TURN, IMPORT_TURN, importCvs, toFitCard } from "./fit-steps.ts";
import { firstTurnCalls, shownId } from "./job-steps.ts";
import { openNew, openRow } from "./draft-steps.ts";
import { messagesOf } from "./messages.ts";
import { drawnPng, held, holds, pick, png, refusal } from "./picture-steps.ts";

const neverInFront = watchFront();
const desktop = join(import.meta.dirname, "../..");
const forms = await startFormServer();
const link = forms.pageUrl("employer");
const form = forms.pageUrl("greenhouse");
const turns = [IMPORT_TURN, { calls: firstTurnCalls(form) }, FIT_TURN];
const blocks = {
  name: "blocks.heic",
  type: "image/heic",
  bytes: [...readFileSync(join(desktop, "tests/fixtures/blocks.heic"))],
};
const server = await createServer({
  configFile: join(desktop, "vite.config.ts"),
  root: join(desktop, "src", "renderer"),
  server: { host: "127.0.0.1", port: 0 },
  logLevel: "warn",
});
before(async () => {
  await server.listen();
}, LIMIT);

after(async () => {
  await Promise.all([forms.close(), server.close()]);
}, LIMIT);

async function open(name: string, language: "en" | "ar") {
  const address = server.resolvedUrls?.local[0];
  assert.ok(address);
  const data = freshFolder(name);
  const dev = freshFolder(`${name} Dev`);
  writeFileSync(fakeHarnessFile(data), JSON.stringify({ turns }));
  writeFileSync(join(dev, "settings.json"), JSON.stringify({ language, appearance: "light" }));
  return startDevApp(data, new URL(address).origin);
}

void test("the development app loads its HEIC worker from Vite", LIMIT, async () => {
  const app = await open("photo-worker", "en");
  const say = messagesOf("en");
  try {
    const { page } = app;
    await shown(page.locator("[data-screen]"), { timeout: STEP_MS });
    await importCvs(page);
    await toFitCard(page, say, { link, form });
    await pick(page, [blocks, png("end.png", await drawnPng(page, "Form"))]);
    await shown(page.getByRole("img", { name: "end.png" }), { timeout: STEP_MS });
    assert.deepEqual(await held(page, say), ["blocks.jpg", "end.png"]);
  } finally {
    await app.close();
  }
});

async function holdWorker(page: Page, release: Promise<void>) {
  const started = Promise.withResolvers<void>();
  await page.context().route(
    /worker_file/u,
    async (route) => {
      started.resolve();
      await release;
      await route.continue();
    },
    { times: 1 },
  );
  return () => started.promise;
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, cancel waiting files while keeping the photo already converting`,
    LIMIT,
    async () => {
      const app = await open(`photo-wait-${language}`, language);
      const say = messagesOf(language);
      const release = Promise.withResolvers<void>();
      try {
        const { page } = app;
        await shown(page.locator("[data-screen]"), { timeout: STEP_MS });
        await importCvs(page);
        await toFitCard(page, say, { link, form });
        const later = png("later.png", await drawnPng(page, "Later"));
        const started = await holdWorker(page, release.promise);
        await pick(page, [blocks]);
        await started();
        const preparing = page.locator("[data-part=preparing-photo]");
        assert.equal(await preparing.count(), 1);
        await shown(preparing.getByText(say("composer.preparing"), { exact: true }));
        assert.equal(await preparing.locator("bdi").textContent(), blocks.name);
        assert.deepEqual(await held(page, say), []);
        await pick(page, [later]);
        const cancel = page.locator("[data-part=cancel-waiting]");
        assert.equal(await cancel.count(), 1);
        await shown(cancel);
        await page.screenshot({
          path: join(desktop, "dist/e2e/composer-photos", language + "-waiting.png"),
        });
        await cancel.click();
        await shown(cancel, { state: "hidden" });
        const field = page.getByRole("textbox", { name: say("composer.label") });
        assert.equal(await field.evaluate((el) => el === document.activeElement), true);
        await field.fill("Please check the photo.");
        const send = page.getByRole("button", { name: say("composer.send") });
        assert.equal(await send.isEnabled(), false);
        const tile = await preparing.locator("..").elementHandle();
        release.resolve();
        await holds(page, say, 1);
        assert.equal(await preparing.count(), 0);
        assert.equal(await tile.evaluate((el) => el.querySelector("img")?.alt), "blocks.jpg");
        assert.deepEqual(await held(page, say), ["blocks.jpg"]);
        assert.ok(await send.isEnabled());
      } finally {
        release.resolve();
        await app.close();
      }
    },
  );
  void test(
    `in ${language}, remove a converting photo after returning to its draft and keep the next file`,
    LIMIT,
    async () => {
      const app = await open(`photo-remove-${language}`, language);
      const say = messagesOf(language);
      const release = Promise.withResolvers<void>();
      try {
        const { page } = app;
        await shown(page.locator("[data-screen]"), { timeout: STEP_MS });
        await importCvs(page);
        await toFitCard(page, say, { link, form });
        const id = shownId(page);
        const started = await holdWorker(page, release.promise);
        const name = "نموذج الطلب (work copy).heic";
        const later = png("later.png", await drawnPng(page, "Later"));
        await pick(page, [{ ...blocks, name }, later]);
        await started();
        const preparing = page.locator("[data-part=preparing-photo]");
        assert.equal(await preparing.count(), 1);
        await openNew(page, say);
        await shown(preparing, { state: "hidden" });
        await openRow(page, id);
        await shown(preparing.getByText(name, { exact: true }));
        await page.screenshot({
          path: join(desktop, "dist/e2e/composer-photos", language + "-preparing.png"),
        });
        await page.getByRole("button", { name: say("composer.removePicture", { name }) }).click();
        await holds(page, say, 1);
        assert.deepEqual(await held(page, say), ["later.png"]);
        assert.equal(await preparing.count(), 0);
        assert.equal(await page.locator("[data-part=attach-refused]").textContent(), "");
        const field = page.getByRole("textbox", { name: say("composer.label") });
        assert.equal(await field.evaluate((el) => el === document.activeElement), true);
        await field.fill("Check the second photo.");
        assert.ok(await page.getByRole("button", { name: say("composer.send") }).isEnabled());
      } finally {
        release.resolve();
        await app.close();
      }
    },
  );
  void test(
    `in ${language}, a worker that fails to start cannot block later attachments`,
    LIMIT,
    async () => {
      const app = await open(`photo-worker-failure-${language}`, language);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await shown(page.locator("[data-screen]"), { timeout: STEP_MS });
        await importCvs(page);
        await toFitCard(page, say, { link, form });
        await page.context().route(/worker_file/u, (route) => route.abort(), { times: 1 });
        await pick(page, [blocks]);
        const message = page.locator("[data-part=attach-refused]").filter({ hasText: blocks.name });
        await shown(message, { timeout: STEP_MS });
        assert.notEqual(
          await message.textContent(),
          say("composer.refused.kind", { name: blocks.name }),
        );
        await refusal(page, say("composer.refused.conversion", { name: blocks.name }));
        assert.equal(await page.locator("[data-part=preparing-photo]").count(), 0);
        await page.screenshot({ path: join(desktop, "dist", `photo-failure-${language}.png`) });
        await pick(page, [
          { ...blocks, name: "new.heif" },
          png("after.png", await drawnPng(page, "Next")),
        ]);
        await holds(page, say, 2);
        assert.deepEqual(await held(page, say), ["new.jpg", "after.png"]);
        await page
          .getByRole("textbox", { name: say("composer.label") })
          .fill("Check these pictures.");
        assert.equal(
          await page.getByRole("button", { name: say("composer.send") }).isEnabled(),
          true,
        );
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
