import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createServer } from "vite";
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
import { checkTile, holdWorker } from "./photo-tile.ts";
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

void test(
  "Remove lets the next file through while the decoder import is stalled",
  LIMIT,
  async () => {
    const app = await open("photo-import", "en");
    const say = messagesOf("en");
    const release = Promise.withResolvers<void>();
    try {
      const { page } = app;
      await shown(page.locator("[data-screen]"), { timeout: STEP_MS });
      await importCvs(page);
      await toFitCard(page, say, { link, form });
      const started = await holdWorker(page, release.promise, /worker\.js\?worker(?:&|$)/u);
      await pick(page, [blocks, png("next.png", await drawnPng(page, "Next"))]);
      await started();
      const remove = page.getByRole("button", {
        name: say("composer.removePicture", { name: blocks.name }),
      });
      await shown(remove);
      await remove.click();
      await holds(page, say, 1);
      assert.deepEqual(await held(page, say), ["next.png"]);
      await page.locator("#composer").fill("Check the next picture.");
      assert.ok(await page.getByRole("button", { name: say("composer.send") }).isEnabled());
      release.resolve();
      await pick(page, [{ ...blocks, name: "retry.heic" }]);
      await holds(page, say, 2);
      assert.deepEqual(await held(page, say), ["next.png", "retry.jpg"]);
    } finally {
      release.resolve();
      await app.close();
    }
  },
);

void test("an animated picture can be removed during preparation", LIMIT, async () => {
  const app = await open("photo-animated-remove", "en");
  const say = messagesOf("en");
  try {
    const { page } = app;
    await shown(page.locator("[data-screen]"), { timeout: STEP_MS });
    await importCvs(page);
    await toFitCard(page, say, { link, form });
    const frames = readFileSync(join(desktop, "tests/fixtures/two-frames.png"));
    await page.evaluate(() => {
      const watch = new MutationObserver(() => {
        const first = document.querySelector("[data-part=preparing-photo]");
        if (!first) return;
        watch.disconnect();
        if (first.querySelector("bdi")?.textContent === "frames.png")
          first.closest("li")?.querySelector("button")?.click();
      });
      watch.observe(document.body, { childList: true, subtree: true });
    });
    await pick(page, [
      png("frames.png", [...frames]),
      png("next.png", await drawnPng(page, "Next")),
    ]);
    await shown(page.getByRole("img", { name: "next.png" }));
    assert.deepEqual(await held(page, say), ["next.png"]);
    assert.equal(await page.locator("[data-part=attach-refused]").textContent(), "");
  } finally {
    await app.close();
  }
});

void test("removing the preparing photo clears the earlier batch warning", LIMIT, async () => {
  const app = await open("photo-clear", "en");
  const say = messagesOf("en");
  const first = Promise.withResolvers<void>();
  const second = Promise.withResolvers<void>();
  try {
    const { page } = app;
    await shown(page.locator("[data-screen]"), { timeout: STEP_MS });
    await importCvs(page);
    await toFitCard(page, say, { link, form });
    const active = await holdWorker(page, first.promise);
    const name = "unknown.bin";
    await pick(page, [{ name, type: "application/octet-stream", bytes: [1] }, blocks]);
    await active();
    const next = await holdWorker(page, second.promise);
    await pick(page, [{ ...blocks, name: "later.heic" }]);
    await shown(page.locator("[data-part=cancel-waiting]"));
    first.resolve();
    await next();
    await refusal(page, say("composer.refused.kind", { name }));
    await page
      .getByRole("button", { name: say("composer.removePicture", { name: "later.heic" }) })
      .click();
    await holds(page, say, 1);
    assert.equal(await page.locator("[data-part=attach-refused]").textContent(), "");
  } finally {
    first.resolve();
    second.resolve();
    await app.close();
  }
});

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, the preparing photo fits and announces a short mixed-script name`,
    LIMIT,
    async () => {
      const app = await open(`photo-tile-${language}`, language);
      const say = messagesOf(language);
      const release = Promise.withResolvers<void>();
      try {
        const { page } = app;
        await shown(page.locator("[data-screen]"), { timeout: STEP_MS });
        await importCvs(page);
        await toFitCard(page, say, { link, form });
        const status = page.locator("[data-part=photo-status][role=status]");
        const original = await status.elementHandles();
        const started = await holdWorker(page, release.promise);
        const name = language === "ar" ? "a.heic" : "ص.heic";
        await pick(page, [{ ...blocks, name }]);
        await started();
        const tile = page.locator("[data-part=preparing-photo]");
        await shown(tile);
        await page.screenshot({
          path: join(desktop, "dist/e2e/composer-photos", language + "-short.png"),
        });
        await checkTile(tile);
        assert.equal(original.length, 1);
        assert.equal(await original[0]?.evaluate((el) => el.isConnected), true);
        assert.ok((await status.textContent())?.includes(name));
        assert.ok((await status.textContent())?.includes(say("composer.preparing")));
        release.resolve();
        await holds(page, say, 1);
        assert.equal(await status.textContent(), "");
      } finally {
        release.resolve();
        await app.close();
      }
    },
  );
  void test(
    `in ${language}, preparing another photo keeps the focused Remove button visible`,
    LIMIT,
    async () => {
      const app = await open(`photo-focus-${language}`, language);
      const say = messagesOf(language);
      const release = Promise.withResolvers<void>();
      try {
        const { page } = app;
        await shown(page.locator("[data-screen]"), { timeout: STEP_MS });
        await importCvs(page);
        await toFitCard(page, say, { link, form });
        const bytes = await drawnPng(page, "Form");
        const pictures = Array.from({ length: 8 }, (_, i) => png(`form-${i}.png`, bytes));
        await pick(page, pictures);
        await holds(page, say, pictures.length);
        const first = page.getByRole("button", {
          name: say("composer.removePicture", { name: "form-0.png" }),
        });
        await first.focus();
        const visible = () =>
          first.evaluate((button) => {
            const row = button.closest("ul")?.getBoundingClientRect();
            const rect = button.getBoundingClientRect();
            return (
              document.activeElement === button &&
              row &&
              rect.x >= row.x &&
              rect.x + rect.width <= row.x + row.width
            );
          });
        assert.ok(await visible());
        const started = await holdWorker(page, release.promise);
        await pick(page, [blocks]);
        await started();
        await shown(page.locator("[data-part=preparing-photo]"));
        await page.screenshot({
          path: join(desktop, "dist/e2e/composer-photos", language + "-focus.png"),
        });
        assert.ok(await visible());
        await page.keyboard.press("Space");
        assert.deepEqual(
          await held(page, say),
          pictures.slice(1).map((item) => item.name),
        );
        release.resolve();
        await holds(page, say, pictures.length);
      } finally {
        release.resolve();
        await app.close();
      }
    },
  );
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
        const notice = page.locator("#draft-files-note");
        assert.equal(await notice.textContent({ timeout: STEP_MS }), say("composer.draftFiles"));
        assert.deepEqual(await held(page, say), []);
        await pick(page, [later]);
        const cancel = page.locator("[data-part=cancel-waiting]");
        assert.equal(await cancel.count(), 1);
        await shown(cancel);
        assert.equal(await notice.count(), 1);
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
        const notice = page.locator("#draft-files-note");
        assert.equal(await notice.count(), 1);
        await openNew(page, say);
        await shown(preparing, { state: "hidden" });
        assert.equal(await notice.count(), 0);
        await openRow(page, id);
        await shown(preparing.getByText(name, { exact: true }));
        assert.equal(await notice.count(), 1);
        await page.screenshot({
          path: join(desktop, "dist/e2e/composer-photos", language + "-preparing.png"),
        });
        await page.getByRole("button", { name: say("composer.removePicture", { name }) }).click();
        await holds(page, say, 1);
        assert.deepEqual(await held(page, say), ["later.png"]);
        assert.equal(await notice.count(), 1);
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
