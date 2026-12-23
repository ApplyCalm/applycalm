import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { HOLD_MS } from "../../src/renderer/workspace/more-menu.ts";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, watchFront } from "./app.ts";
import { appWith, FIT_TURN, IMPORT_TURN, importCvs, toFitCard } from "./fit-steps.ts";
import { wide } from "./frame-steps.ts";
import { dropFolder, finishFolderChoice, samples } from "./folder-steps.ts";
import { firstTurnCalls } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { drawnPng, held, holds, pick, png } from "./picture-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const link = forms.pageUrl("employer");
const form = forms.pageUrl("greenhouse");
const turns = [IMPORT_TURN, { calls: firstTurnCalls(form) }, FIT_TURN];
const say = messagesOf("en");
const nameOf = (index: number) => `form-${index}.png`;
const preview = (page: Page, index: number) =>
  page.getByRole("button", { name: say("composer.previewPicture", { name: nameOf(index) }) });

async function draft(page: Page, count: number) {
  await importCvs(page);
  await toFitCard(page, say, { link, form });
  const bytes = await drawnPng(page, "Question");
  await pick(
    page,
    Array.from({ length: count }, (_, i) => png(nameOf(i + 1), bytes)),
  );
  await holds(page, say, count);
}

// Measure in the page so a slow test driver cannot count toward the double-click interval. The time
// comes in an object, which the page answers with as soon as it listens for the click.
function timeUntilPageReturns(): { readonly away: Promise<number> } {
  const away = new Promise<number>((resolve) => {
    addEventListener(
      "pointerdown",
      (press) => {
        const observer = new MutationObserver(() => {
          if (!document.querySelector("[data-part=browser] [data-part=page]")) return;
          observer.disconnect();
          resolve(performance.now() - press.timeStamp);
        });
        observer.observe(document.body, { attributes: true, subtree: true, childList: true });
      },
      { capture: true, once: true },
    );
  });
  return { away };
}

for (const how of ["close", "backdrop"] as const) {
  void test(
    `the browser stays away through a double click on the picture preview's ${how}`,
    LIMIT,
    async () => {
      const app = await appWith(`preview-${how}`, "en", turns);
      try {
        const { page } = app;
        await draft(page, 1);
        const area = page.locator("[data-part=browser] [data-part=page]");
        await shown(area);
        await preview(page, 1).click();
        const dialog = page.getByRole("dialog");
        await shown(dialog);
        assert.equal(await area.count(), 0);
        const timed = await page.evaluateHandle(timeUntilPageReturns);
        if (how === "close")
          await dialog.getByRole("button", { name: say("composer.closePreview") }).click();
        else await page.mouse.click(12, 12);
        const away = await timed.evaluate((time) => time.away);
        await timed.dispose();
        await shown(area);
        assert.ok(away >= HOLD_MS - 1, `The page returned after ${away} ms`);
      } finally {
        await app.close();
      }
    },
  );
}

void test("a double click on the extra picture count keeps every picture", LIMIT, async () => {
  const app = await appWith("preview-double", "en", turns);
  try {
    const { page } = app;
    await setPageSize(page, { width: 960, height: 640 });
    await draft(page, 20);
    const more = page.getByRole("button", {
      name: say("composer.morePictures", { remaining: "17" }),
    });
    await shown(more);
    const bounds = await more.boundingBox();
    assert.ok(bounds);
    await page.mouse.dblclick(bounds.x + bounds.width - 14, bounds.y + 14);
    await shown(more, { state: "detached" });
    assert.equal((await held(page, say)).length, 20);
    await page
      .getByRole("button", { name: say("composer.removePicture", { name: nameOf(4) }) })
      .click();
    await holds(page, say, 19);
    assert.equal((await held(page, say)).includes(nameOf(4)), false);
  } finally {
    await app.close();
  }
});

void test("a narrower window keeps the picture that takes focus after Escape", LIMIT, async () => {
  const app = await appWith("preview-resize", "en", turns);
  try {
    const { page } = app;
    await setPageSize(page, { width: 1280, height: 800 });
    await draft(page, 5);
    const fifth = preview(page, 5);
    await fifth.press("Enter");
    const dialog = page.getByRole("dialog");
    await shown(dialog);
    await setPageSize(page, { width: 960, height: 640 });
    await wide(page, "agent", 360);
    await page.keyboard.press("Escape");
    await shown(dialog, { state: "detached" });
    assert.equal(await fifth.count(), 1);
    assert.ok(await fifth.evaluate((button) => button === document.activeElement));
    assert.ok(
      await fifth.evaluate((button) => {
        const box = button.getBoundingClientRect();
        const row = button.closest("ul")?.getBoundingClientRect();
        return row !== undefined && box.left >= row.left && box.right <= row.right;
      }),
      "the focused picture is clipped",
    );
    await shown(fifth);
    await fifth.press("Enter");
    await shown(dialog);
    await page.keyboard.press("Escape");
    await shown(dialog, { state: "detached" });
    assert.ok(await fifth.evaluate((button) => button === document.activeElement));
  } finally {
    await app.close();
  }
});

void test(
  "after leaving a preview, adding a picture to a full row shows the count",
  LIMIT,
  async () => {
    const app = await appWith("preview-add", "en", turns);
    try {
      const { page } = app;
      await setPageSize(page, { width: 960, height: 640 });
      await draft(page, 4);
      await preview(page, 4).press("Enter");
      const dialog = page.getByRole("dialog");
      await shown(dialog);
      await page.keyboard.press("Escape");
      await shown(dialog, { state: "detached" });
      await page.getByRole("textbox", { name: say("composer.label") }).focus();
      await pick(page, [png(nameOf(5), await drawnPng(page, "Question"))]);
      await holds(page, say, 5);
      assert.equal(
        await page
          .getByRole("button", {
            name: say("composer.morePictures", { remaining: "2" }),
          })
          .count(),
        1,
      );
    } finally {
      await app.close();
    }
  },
);

void test(
  "a picture that finishes loading during a preview leaves the opener in reach",
  LIMIT,
  async () => {
    const app = await appWith("preview-loading", "en", turns);
    try {
      const { page } = app;
      await setPageSize(page, { width: 960, height: 640 });
      await draft(page, 4);
      const fourth = preview(page, 4);
      const fifth = png(nameOf(5), await drawnPng(page, "Another question"));
      // Start the read and open the preview in one task, before FileReader can return.
      await fourth.evaluate((button, file) => {
        const data = new DataTransfer();
        data.items.add(new File([new Uint8Array(file.bytes)], file.name, { type: file.type }));
        document
          .querySelector("#composer")
          ?.dispatchEvent(
            new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: data }),
          );
        if (!(button instanceof HTMLButtonElement)) throw new Error("Missing picture button");
        button.focus();
        button.click();
      }, fifth);
      const dialog = page.getByRole("dialog");
      await shown(dialog);
      await holds(page, say, 5);
      await dialog.getByRole("button", { name: say("composer.closePreview") }).click();
      await shown(dialog, { state: "detached" });
      assert.equal(await fourth.count(), 1);
      assert.ok(await fourth.evaluate((button) => button === document.activeElement));
    } finally {
      await app.close();
    }
  },
);

void test("a late folder choice leaves the open picture preview alone", LIMIT, async () => {
  const app = await appWith("preview-folder", "en", turns);
  const { page, userData } = app;
  try {
    await draft(page, 1);
    const folder = await samples(page, userData);
    await page.getByRole("button", { name: say("composer.attach"), exact: true }).click();
    const choosing = page.waitForEvent("filechooser");
    await page.getByRole("menuitem", { name: say("composer.folder") }).click();
    const input = (await choosing).element();
    await preview(page, 1).click();
    const close = page.getByRole("button", { name: say("composer.closePreview") });
    await shown(close);
    const result = await input.evaluateHandle((element) => ({
      changed: new Promise<void>((resolve) => {
        element.addEventListener("change", () => resolve(), { once: true });
      }),
    }));
    await finishFolderChoice(page, folder);
    await result.evaluate(({ changed }) => changed);
    await result.dispose();
    assert.equal(await page.getByRole("dialog", { includeHidden: true }).count(), 1);
    await close.click();
    await shown(page.getByRole("dialog"), { state: "detached" });
    await dropFolder(page, page.locator("#composer"), folder);
    const dialog = page.getByRole("dialog");
    await shown(dialog.getByRole("checkbox", { name: /Map.PNG/u }));
    assert.ok(
      await dialog.getByRole("button", { name: say("composer.attachSelected") }).isDisabled(),
    );
    await holds(page, say, 1);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
