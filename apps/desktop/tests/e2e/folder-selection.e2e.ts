import assert from "node:assert/strict";
import {
  copyFileSync,
  mkdirSync,
  symlinkSync,
  truncateSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, watchFront } from "./app.ts";
import { appWith, FIT_TURN, IMPORT_TURN, importCvs, toFitCard } from "./fit-steps.ts";
import { chooseFolder, dropFolder, finishFolderChoice } from "./folder-steps.ts";
import { chooseOnDisk, pdf } from "./interrupted-steps.ts";
import { HOLD_MS } from "../../src/renderer/workspace/more-menu.ts";
import { firstTurnCalls } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const link = forms.pageUrl("employer");
const form = forms.pageUrl("greenhouse");
const say = messagesOf("en");
const turns = [IMPORT_TURN, { calls: firstTurnCalls(form) }, FIT_TURN];

function sample(base: string, name: string) {
  const root = join(base, name);
  mkdirSync(root);
  copyFileSync(pdf, join(root, name + ".pdf"));
  return root;
}

for (const method of ["pick", "drop"]) {
  void test(method + " lists only the folder's own files", LIMIT, async () => {
    const app = await appWith("folder-links-" + method, "en", turns);
    const { page, userData } = app;
    try {
      await importCvs(page);
      await toFitCard(page, say, { link, form });
      const root = sample(userData, "Samples");
      const other = sample(userData, "Elsewhere");
      symlinkSync(other, join(root, "Shortcut"), "dir");
      symlinkSync(join(other, "Elsewhere.pdf"), join(root, "Link.pdf"), "file");
      symlinkSync(root, join(root, "Self"), "dir");
      if (method === "pick") await chooseFolder(page, say, root, "links");
      else await dropFolder(page, page.locator("#composer"), root);
      const dialog = page.getByRole("dialog");
      await shown(dialog.getByRole("checkbox", { name: "Samples/Samples.pdf" }));
      assert.deepEqual(await dialog.locator("label").allTextContents(), ["Samples/Samples.pdf"]);
      assert.equal(await dialog.getByRole("checkbox", { checked: true }).count(), 0);
    } finally {
      await app.close();
    }
  });
}

void test("a late folder choice leaves the open selection intact", LIMIT, async () => {
  const app = await appWith("folder-late-choice", "en", turns);
  const { page, userData } = app;
  try {
    await importCvs(page);
    await toFitCard(page, say, { link, form });
    const button = page.getByRole("button", { name: say("composer.attach"), exact: true });
    await button.press("Enter");
    const choosing = page.waitForEvent("filechooser");
    await page.getByRole("menuitem", { name: say("composer.folder") }).click();
    await choosing;
    await dropFolder(page, page.locator("#composer"), sample(userData, "Dropped"));
    const dialog = page.getByRole("dialog");
    const choice = dialog.getByRole("checkbox", { name: "Dropped/Dropped.pdf" });
    await shown(choice);
    await choice.click();
    const result = await page.locator("input[webkitdirectory]").evaluateHandle((input) => ({
      changed: new Promise<void>((resolve) => {
        input.addEventListener("change", () => resolve(), { once: true });
      }),
    }));
    await finishFolderChoice(page, sample(userData, "Picked"));
    await result.evaluate(({ changed }) => changed);
    await result.dispose();
    await shown(dialog.getByRole("checkbox", { checked: true }));
    assert.deepEqual(await dialog.locator("label").allTextContents(), ["Dropped/Dropped.pdf"]);
    await dialog.getByRole("button", { name: say("composer.attachSelected") }).click();
    await shown(page.getByText("Dropped.pdf", { exact: true }));
    assert.equal(await page.getByText("Picked.pdf", { exact: true }).count(), 0);
  } finally {
    await app.close();
  }
});

void test("choosing an empty folder explains that there are no files", LIMIT, async () => {
  const app = await appWith("folder-empty-choice", "en", turns);
  const { page, userData } = app;
  try {
    await importCvs(page);
    await toFitCard(page, say, { link, form });
    const empty = join(userData, "Empty");
    mkdirSync(empty);
    await chooseFolder(page, say, empty, "empty-choice");
    const dialog = page.getByRole("dialog");
    await shown(dialog.getByText(say("composer.folderEmpty")), { timeout: 5000 });
    assert.equal(await dialog.getByRole("checkbox").count(), 0);
  } finally {
    await app.close();
  }
});

void test(
  "a pointer closing the folder picker keeps the employer page covered for the second press",
  LIMIT,
  async () => {
    const app = await appWith("folder-close", "en", turns);
    const { page, userData } = app;
    try {
      await importCvs(page);
      await toFitCard(page, say, { link, form });
      await dropFolder(page, page.locator("#composer"), sample(userData, "Sample"));
      await shown(page.getByRole("checkbox", { name: "Sample/Sample.pdf" }));
      const held = await page.evaluateHandle(() => ({
        elapsed: new Promise<number>((resolve) => {
          addEventListener(
            "pointerdown",
            (event) => {
              const watch = new MutationObserver(() => {
                if (!document.querySelector("[data-part=page]")) return;
                watch.disconnect();
                resolve(performance.now() - event.timeStamp);
              });
              watch.observe(document.body, { childList: true, attributes: true, subtree: true });
            },
            { capture: true, once: true },
          );
        }),
      }));
      await page.mouse.click(20, 30);
      await shown(page.getByRole("dialog"), { state: "detached" });
      await shown(page.locator("[data-part=page]"));
      const elapsed = await held.evaluate((value) => value.elapsed);
      await held.dispose();
      assert.ok(elapsed >= HOLD_MS - 1, `Employer page returned after ${elapsed} ms`);
    } finally {
      await app.close();
    }
  },
);

for (const missing of [false, true]) {
  void test(
    `double-click removes one ${missing ? "interrupted file" : "document"}`,
    LIMIT,
    async () => {
      const app = await appWith("remove-twice-" + String(missing), "en", turns);
      const { page, userData } = app;
      try {
        await importCvs(page);
        await toFitCard(page, say, { link, form });
        const paths = Array.from({ length: 6 }, (_, i) => join(userData, i + ".pdf"));
        for (const path of paths) copyFileSync(pdf, path);
        const input = await chooseOnDisk(page, "[data-part=attach-input]", paths);
        if (missing) for (const path of paths) unlinkSync(path);
        await input.dispatchEvent("change", { bubbles: true });
        const list = page.getByRole("list", { name: say("composer.documents") });
        await shown(list.getByText("5.pdf", { exact: true }));
        const first = list.getByRole("button", {
          name: say("composer.removePicture", { name: "0.pdf" }),
        });
        await first.dblclick();
        await shown(first, { state: "detached" });
        assert.equal(await list.getByRole("listitem").count(), 5);
        assert.equal(await list.getByText("1.pdf", { exact: true }).count(), 1);
      } finally {
        await app.close();
      }
    },
  );
}

void test("a missing photo header retains the size warning and blocks Send", LIMIT, async () => {
  const app = await appWith("header-missing", "en", turns);
  const { page, userData } = app;
  try {
    await importCvs(page);
    await toFitCard(page, say, { link, form });
    await page.locator("#composer").fill("Check this.");
    const path = join(userData, "Portfolio");
    writeFileSync(path, Uint8Array.of(255, 216, 255));
    truncateSync(path, 12 * 1024 * 1024);
    const input = await chooseOnDisk(page, "[data-part=attach-input]", [path]);
    await input.evaluate((el) => {
      if (!(el instanceof HTMLInputElement) || !el.files?.[0]?.size) throw new Error("No file");
    });
    unlinkSync(path);
    await input.dispatchEvent("change", { bubbles: true });
    await shown(page.locator("[data-part=attach-refused]").filter({ hasText: "resize" }));
    const send = page.getByRole("button", { name: say("composer.send") });
    assert.ok(await send.isDisabled());
    await page
      .getByRole("button", { name: say("composer.removePicture", { name: "Portfolio" }) })
      .click();
    assert.ok(await send.isEnabled());
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
