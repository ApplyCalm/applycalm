import assert from "node:assert/strict";
import { chmodSync, copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { chooseFolder, dropFolder, pathOrder, samples, shots } from "./folder-steps.ts";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import {
  appWith,
  attachmentShot,
  FIT_TURN,
  IMPORT_TURN,
  importCvs,
  toFitCard,
} from "./fit-steps.ts";
import { firstTurnCalls, shownId, toldData, untilKind, send, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { pdf } from "./interrupted-steps.ts";
import { held, holds, refusal } from "./picture-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const link = forms.pageUrl("employer");
const form = forms.pageUrl("greenhouse");
const turns = [
  IMPORT_TURN,
  { calls: firstTurnCalls(form) },
  FIT_TURN,
  { calls: [{ name: "ac_resume_propose_diff", arguments: { patches: [] } }] },
];

for (const language of ["en", "ar"] as const) {
  for (const appearance of ["light", "dark"] as const) {
    const label = language + "-" + appearance;
    void test(`${label} folder files stay local until chosen and sent`, LIMIT, async () => {
      const app = await appWith("folders-" + label, language, turns, appearance);
      const { page, userData } = app;
      const say = messagesOf(language);
      try {
        await setPageSize(page, { width: 960, height: 640 });
        await importCvs(page);
        const card = await toFitCard(page, say, { link, form });
        const folder = await samples(page, userData);
        const field = page.locator("#composer");
        await field.fill("Check these samples.");
        if (appearance === "light") await chooseFolder(page, say, folder, label);
        else await dropFolder(page, field, folder);
        const dialog = page.getByRole("dialog");
        await shown(dialog, { timeout: 5000 });
        const options = dialog.getByRole("checkbox");
        await shown(options.first());
        assert.equal(await options.count(), 3);
        assert.equal(await dialog.getByRole("checkbox", { checked: true }).count(), 0);
        assert.equal(await dialog.getByText("notes.txt").count(), 0);
        assert.equal(await page.locator("[data-part=page]").count(), 0);
        const attach = dialog.getByRole("button", { name: say("composer.attachSelected") });
        assert.ok(await attach.isDisabled());
        await dialog.getByRole("checkbox", { name: /نماذج.*Draft.pdf/u }).press("Space");
        await dialog.getByRole("checkbox", { name: /Map.PNG/u }).click();
        await attachmentShot(page, join(shots, label + ".png"));
        await pathOrder(dialog);
        await attach.click();
        await holds(page, say, 1);
        await shown(page.getByText("Draft.pdf", { exact: true }));
        assert.deepEqual(await held(page, say), ["Map.PNG"]);
        assert.equal(await field.inputValue(), "Check these samples.");
        assert.equal(await field.evaluate((el) => document.activeElement === el), true);
        await field.press("Enter");
        const feed = page.locator("[data-part=feed]");
        await shown(feed.getByText("Draft.pdf", { exact: true }), { timeout: STEP_MS });
        assert.equal(await feed.getByText("Draft.pdf", { exact: true }).count(), 1);
        assert.equal(await feed.getByText(/Samples\/|نماذج|notes.txt/u).count(), 0);
        await card.getByRole("button", { name: say("fit.tailor") }).click();
        await untilKind(page, "tailor");
        const task = toldData(userData).at(-1) ?? "";
        assert.match(task, /Draft\.pdf/u);
        assert.doesNotMatch(task, /Samples\/|نماذج|notes\.txt/u);
        assert.ok(!task.includes(userData));
      } finally {
        await app.close();
      }
    });
  }
}

void test(
  "a folder dropped on the sidebar can be cancelled without altering the draft",
  LIMIT,
  async () => {
    const app = await appWith("folder-cancel", "en", turns);
    const { page, userData } = app;
    const say = messagesOf("en");
    try {
      await importCvs(page);
      await toFitCard(page, say, { link, form });
      const field = page.locator("#composer");
      await field.fill("Please review.");
      const row = page.locator(`a[href$="workspace/${shownId(page)}"]`);
      await dropFolder(page, row, await samples(page, userData));
      await shown(page.getByRole("dialog"), { timeout: 5000 });
      await page.getByRole("checkbox", { name: /Map.PNG/u }).click();
      await page.keyboard.press("Escape");
      await shown(page.getByRole("dialog"), { state: "hidden" });
      assert.equal(await field.inputValue(), "Please review.");
      assert.deepEqual(await held(page, say), []);
      assert.equal(await page.locator("#draft-files-note").count(), 0);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a folder waits for site confirmation and cancel leaves the chooser empty next time",
  LIMIT,
  async () => {
    const app = await appWith("folder-early", "en", turns);
    const { page, userData } = app;
    const say = messagesOf("en");
    try {
      await importCvs(page);
      await send(page, say, link);
      const site = await siteCard(page, say, form);
      const folder = await samples(page, userData);
      const field = page.locator("#composer");
      await dropFolder(page, field, folder);
      await refusal(page, say("composer.refused.early"));
      assert.equal(await page.getByRole("dialog").count(), 0);
      await site.getByRole("button", { name: say("site.confirm") }).click();
      await shown(page.getByText(say("fit.title"), { exact: true }), { timeout: STEP_MS });
      const dialog = page.getByRole("dialog");
      const cancel = dialog.getByRole("button", { name: say("composer.cancelFolder") });
      for (const pass of [1, 2]) {
        await dropFolder(page, field, folder);
        const map = dialog.getByRole("checkbox", { name: /Map.PNG/u });
        await shown(map);
        assert.ok(!(await map.isChecked()));
        if (pass === 1) await map.click();
        await cancel.click();
        await shown(dialog, { state: "hidden" });
      }
      const empty = join(userData, "Unsupported");
      mkdirSync(empty);
      writeFileSync(join(empty, "notes.txt"), "Private");
      await dropFolder(page, field, empty);
      await shown(dialog.getByText(say("composer.folderEmpty")));
      await attachmentShot(page, join(shots, "empty.png"));
      assert.equal(await dialog.getByRole("checkbox").count(), 0);
      await cancel.click();
      assert.deepEqual(await held(page, say), []);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a long folder scrolls to the last file, then the ordinary file picker still works",
  LIMIT,
  async () => {
    const app = await appWith("folder-many", "ar", turns, "dark");
    const { page, userData } = app;
    const say = messagesOf("ar");
    try {
      await importCvs(page);
      await toFitCard(page, say, { link, form });
      const folder = join(userData, "Reports");
      mkdirSync(folder);
      for (let i = 0; i < 105; i += 1) writeFileSync(join(folder, `Report-${i}.pdf`), "");
      const long = "Z".repeat(165) + ".pdf";
      copyFileSync(pdf, join(folder, long));
      const field = page.locator("#composer");
      await dropFolder(page, field, folder);
      const dialog = page.getByRole("dialog");
      const last = dialog.getByRole("checkbox", { name: "Reports/" + long });
      await shown(last, { timeout: STEP_MS });
      assert.equal(await dialog.getByRole("checkbox").count(), 106);
      await last.press("Space");
      await attachmentShot(page, join(shots, "long.png"));
      const gap = await dialog
        .locator("label")
        .filter({ hasText: long })
        .evaluate((el) => {
          const list = el.closest("ul");
          if (!list) throw new Error("Missing folder list");
          const text = new Range();
          text.selectNodeContents(el);
          return text.getBoundingClientRect().left - list.getBoundingClientRect().left;
        });
      assert.ok(gap >= 12, "The Arabic scrollbar must clear the wrapped path");
      await dialog.getByRole("button", { name: say("composer.attachSelected") }).click();
      await shown(page.getByText(long, { exact: true }));
      await page.getByRole("button", { name: say("composer.attach"), exact: true }).click();
      const files = page.getByRole("menuitem", { name: say("composer.files") });
      await shown(files);
      const choosing = page.waitForEvent("filechooser");
      await files.click();
      const chooser = await choosing;
      assert.ok(chooser.isMultiple());
      await chooser.setFiles(pdf);
      await shown(page.getByText("cv.pdf", { exact: true }));
      assert.equal(await page.getByText(/Report-\d+\.pdf/u).count(), 0);
    } finally {
      await app.close();
    }
  },
);

void test("a drop onto an open picker cannot change what Attach will add", LIMIT, async () => {
  const app = await appWith("folder-open", "en", turns);
  const { page, userData } = app;
  const say = messagesOf("en");
  try {
    await importCvs(page);
    await toFitCard(page, say, { link, form });
    const folder = join(userData, "Original");
    mkdirSync(folder);
    copyFileSync(pdf, join(folder, "Chosen.pdf"));
    const other = await samples(page, userData);
    await dropFolder(page, page.locator("#composer"), folder);
    const dialog = page.getByRole("dialog");
    const choice = dialog.getByRole("checkbox", { name: "Original/Chosen.pdf" });
    await shown(choice);
    await choice.click();
    await dropFolder(page, dialog, other);
    await dropFolder(page, dialog, pdf);
    await shown(choice);
    assert.ok(await choice.isChecked());
    assert.equal(await dialog.getByRole("checkbox").count(), 1);
    await dialog.getByRole("button", { name: say("composer.attachSelected") }).click();
    await shown(page.getByText("Chosen.pdf", { exact: true }));
    assert.equal(await page.getByText("cv.pdf", { exact: true }).count(), 0);
  } finally {
    await app.close();
  }
});

void test(
  "cancelling a mixed drop leaves even the loose file out of the draft",
  LIMIT,
  async () => {
    const app = await appWith("folder-mixed", "en", turns);
    const { page, userData } = app;
    const say = messagesOf("en");
    try {
      await importCvs(page);
      await toFitCard(page, say, { link, form });
      const folder = await samples(page, userData);
      const field = page.locator("#composer");
      const dialog = page.getByRole("dialog");
      await dropFolder(page, field, folder, pdf);
      await shown(dialog.getByRole("checkbox", { name: /Map.PNG/u }));
      await page.keyboard.press("Escape");
      await shown(dialog, { state: "hidden" });
      assert.equal(await page.getByText("cv.pdf", { exact: true }).count(), 0);
      assert.equal(await page.locator("#draft-files-note").count(), 0);
      await dropFolder(page, field, folder, pdf);
      const loose = dialog.getByRole("checkbox", { name: "cv.pdf", exact: true });
      await shown(loose);
      assert.equal(await dialog.getByRole("checkbox", { checked: true }).count(), 0);
      await loose.click();
      await dialog.getByRole("button", { name: say("composer.attachSelected") }).click();
      await shown(page.getByText("cv.pdf", { exact: true }));
      assert.deepEqual(await held(page, say), []);
      assert.equal(await page.getByText("Draft.pdf", { exact: true }).count(), 0);
    } finally {
      await app.close();
    }
  },
);

void test(
  "folder paths keep adjacent Arabic names in order and preserve spaces",
  LIMIT,
  async () => {
    const app = await appWith("folder-names", "ar", turns);
    const { page, userData } = app;
    try {
      await importCvs(page);
      await toFitCard(page, messagesOf("ar"), { link, form });
      const root = join(userData, "Jobs");
      for (const name of ["Job A", "Job  A", "نماذج/طلبات"]) {
        const folder = join(root, name);
        mkdirSync(folder, { recursive: true });
        copyFileSync(pdf, join(folder, "Draft.pdf"));
      }
      await dropFolder(page, page.locator("#composer"), root);
      const dialog = page.getByRole("dialog");
      await shown(dialog.getByRole("checkbox", { name: /نماذج/u }));
      await attachmentShot(page, join(shots, "paths.png"));
      const widths = await dialog
        .locator("label")
        .filter({ hasText: "Job A" })
        .evaluateAll((labels) =>
          labels.map((label) => {
            const text = new Range();
            text.selectNodeContents(label);
            return text.getBoundingClientRect().width;
          }),
        );
      await pathOrder(dialog, true);
      assert.equal(new Set(widths).size, 2);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a blocked subfolder leaves readable siblings available with a warning",
  LIMIT,
  async () => {
    const app = await appWith("folder-blocked", "en", turns);
    const { page, userData } = app;
    const say = messagesOf("en");
    const root = join(userData, "Samples");
    const blocked = join(root, "Private");
    mkdirSync(blocked, { recursive: true });
    copyFileSync(pdf, join(root, "Visible.pdf"));
    copyFileSync(pdf, join(blocked, "Hidden.pdf"));
    try {
      await importCvs(page);
      await toFitCard(page, say, { link, form });
      chmodSync(blocked, 0o000);
      await dropFolder(page, page.locator("#composer"), root);
      const dialog = page.getByRole("dialog");
      const visible = dialog.getByRole("checkbox", { name: /Visible.pdf/u });
      await shown(visible, { timeout: 5000 });
      await shown(dialog.getByRole("alert"), { timeout: 5000 });
      assert.equal(await dialog.getByRole("checkbox").count(), 1);
      await attachmentShot(page, join(shots, "partial.png"));
      await visible.click();
      await dialog.getByRole("button", { name: say("composer.attachSelected") }).click();
      await shown(page.getByText("Visible.pdf", { exact: true }));
    } finally {
      chmodSync(blocked, 0o700);
      await app.close();
    }
  },
);

for (const language of ["en", "ar"] as const) {
  void test(language + " folder pages keep choices across the whole list", LIMIT, async () => {
    const app = await appWith(
      "folder-pages-" + language,
      language,
      turns,
      language === "ar" ? "dark" : "light",
    );
    const { page, userData } = app;
    const say = messagesOf(language);
    try {
      await importCvs(page);
      await toFitCard(page, say, { link, form });
      const root = join(userData, "Samples");
      mkdirSync(root);
      for (let i = 100; i <= 500; i += 1) copyFileSync(pdf, join(root, i + ".pdf"));
      await dropFolder(page, page.locator("#composer"), root);
      const dialog = page.getByRole("dialog");
      const options = dialog.getByRole("checkbox");
      await shown(options.first(), { timeout: STEP_MS });
      assert.equal(await options.count(), 200);
      const next = dialog.getByRole("button", { name: say("composer.folderNext") });
      const previous = dialog.getByRole("button", { name: say("composer.folderPrevious") });
      assert.ok(await previous.isDisabled());
      const ink = (button: typeof previous) => button.evaluate((el) => getComputedStyle(el).color);
      assert.notEqual(await ink(previous), await ink(next));
      await options.first().click();
      await next.click();
      await shown(dialog.getByRole("checkbox", { name: "Samples/300.pdf" }));
      assert.equal(await options.count(), 200);
      assert.ok(!(await options.first().isChecked()));
      await next.click();
      await shown(dialog.getByRole("checkbox", { name: "Samples/500.pdf" }));
      assert.equal(await options.count(), 1);
      assert.ok(await next.isDisabled());
      assert.notEqual(await ink(previous), await ink(next));
      await options.first().press("Space");
      await previous.click();
      await previous.click();
      await shown(dialog.getByRole("checkbox", { name: "Samples/100.pdf", checked: true }));
      await attachmentShot(page, join(shots, language + "-pages.png"));
      await dialog.getByRole("button", { name: say("composer.attachSelected") }).click();
      await shown(page.getByText("100.pdf", { exact: true }));
      await shown(page.getByText("500.pdf", { exact: true }));
      assert.equal(await page.getByText("300.pdf", { exact: true }).count(), 0);
    } finally {
      await app.close();
    }
  });
}

void test("the app never came to the front while the tests ran", neverInFront);
