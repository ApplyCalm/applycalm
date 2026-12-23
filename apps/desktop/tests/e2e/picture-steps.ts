// What the end-to-end tests of the message box's pictures share: a made-up picture the page
// draws, and the person's ways to attach one. No test presses the paperclip, which opens the
// system's file chooser, and none touches the clipboard of the person at this machine.
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import { shown, shownWhen, STEP_MS } from "./app.ts";
import { axeFindings } from "./measure.ts";
import type { Say } from "./messages.ts";
import { within } from "./waits.ts";

export interface Sent {
  readonly name: string;
  readonly type: string;
  readonly bytes: readonly number[];
}

/** A PNG the page draws: a made-up form with `words` on it (AGENTS.md, rule 8). */
export const drawnPng = (page: Page, words: string): Promise<number[]> =>
  page.evaluate(async (text) => {
    const canvas = new OffscreenCanvas(640, 400);
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("The page gave no 2D canvas");
    context.fillStyle = "white";
    context.fillRect(0, 0, 640, 400);
    context.fillStyle = "black";
    context.font = "24px sans-serif";
    // These English form labels start at x=32 even when the app around them is in Arabic.
    context.direction = "ltr";
    context.fillText(text, 32, 56);
    context.strokeStyle = "gray";
    for (const row of [0, 1, 2]) context.strokeRect(32, 96 + row * 88, 576, 56);
    const blob = await canvas.convertToBlob({ type: "image/png" });
    return [...new Uint8Array(await blob.arrayBuffer())];
  }, words);

export const png = (name: string, bytes: readonly number[]): Sent => ({
  name,
  type: "image/png",
  bytes,
});

/** Picks `files` in the paperclip's chooser, as the person does, with no chooser opened. */
export async function pick(page: Page, files: readonly Sent[]): Promise<void> {
  await page.locator("[data-part=attach-input]").setInputFiles(
    files.map(({ name, type, bytes }) => ({
      name,
      mimeType: type,
      buffer: Buffer.from(bytes),
    })),
  );
}

const box = (page: Page) => page.locator("form").filter({ has: page.locator("#composer") });

/** Pastes `file` into the field, and answers whether the field left the paste to the pictures. */
export const paste = (page: Page, file: Sent): Promise<boolean> =>
  page.locator("#composer").evaluate((field, sent) => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(sent.bytes)], sent.name, { type: sent.type }));
    const event = new ClipboardEvent("paste", {
      bubbles: true,
      cancelable: true,
      clipboardData: data,
    });
    field.dispatchEvent(event);
    return event.defaultPrevented;
  }, file);

/** The colours of the box's edge and of its ground. */
export const look = (page: Page): Promise<{ edge: string; ground: string }> =>
  box(page).evaluate((form) => {
    const { borderTopColor, backgroundColor } = getComputedStyle(form);
    return { edge: borderTopColor, ground: backgroundColor };
  });

/** Holds `file` over the box, as a drag from the desktop does, until the box shows the mark. */
export async function hover(page: Page, file: Sent): Promise<void> {
  await box(page).evaluate((form, sent) => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(sent.bytes)], sent.name, { type: sent.type }));
    const held = { bubbles: true, cancelable: true, dataTransfer: data };
    form.dispatchEvent(new DragEvent("dragover", held));
  }, file);
  await shown(page.locator("form[data-over]"), { timeout: STEP_MS });
}

/** Drags `file` over the box, waits for the box to show the mark, drops it, and waits for the mark to go. */
export const drop = (page: Page, file: Sent): Promise<void> =>
  within(
    box(page).evaluate(async (form, sent) => {
      const data = new DataTransfer();
      data.items.add(new File([new Uint8Array(sent.bytes)], sent.name, { type: sent.type }));
      const dragged = (type: string) =>
        new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data });
      const marked = (on: boolean) =>
        new Promise<void>((resolve) => {
          const watch = new MutationObserver(() => {
            if (form.hasAttribute("data-over") !== on) return;
            watch.disconnect();
            resolve();
          });
          watch.observe(form, { attributes: true, attributeFilter: ["data-over"] });
        });
      const shows = marked(true);
      form.dispatchEvent(dragged("dragover"));
      await shows;
      const gone = marked(false);
      form.dispatchEvent(dragged("drop"));
      await gone;
    }, file),
    "The box did not show and then drop the mark of a drag",
  );

/** What the person does to the box in one task, in this order, before the page draws again. */
interface AtOnce {
  /** Presses the box's Send. */
  readonly send?: boolean;
  readonly drop?: readonly Sent[];
  readonly paste?: readonly Sent[];
  /** Presses Enter in the field. */
  readonly enter?: boolean;
}

export const atOnce = (page: Page, does: AtOnce): Promise<void> =>
  box(page).evaluate((form, { send, drop: drops, paste: pastes, enter }) => {
    const field = form.querySelector("textarea");
    const dropped = new DataTransfer();
    for (const { name, type, bytes } of drops ?? [])
      dropped.items.add(new File([new Uint8Array(bytes)], name, { type }));
    const pasted = new DataTransfer();
    for (const { name, type, bytes } of pastes ?? [])
      pasted.items.add(new File([new Uint8Array(bytes)], name, { type }));
    const once = { bubbles: true, cancelable: true };
    if (send === true) form.querySelector<HTMLButtonElement>("button[type=submit]")?.click();
    if (dropped.items.length > 0)
      form.dispatchEvent(new DragEvent("drop", { ...once, dataTransfer: dropped }));
    if (pasted.items.length > 0)
      field?.dispatchEvent(new ClipboardEvent("paste", { ...once, clipboardData: pasted }));
    if (enter === true)
      field?.dispatchEvent(new KeyboardEvent("keydown", { ...once, key: "Enter" }));
  }, does);

// Remove sits over Preview, so even the corners of a 24 px square must belong to Remove.
export async function checkRemove(page: Page, say: Say, name: string) {
  const remove = page.getByRole("button", {
    name: say("composer.removePicture", { name }),
  });
  const target = await remove.evaluate((button) => {
    const { x, y, width, height } = button.getBoundingClientRect();
    const inside = (dx: number, dy: number) =>
      button.contains(document.elementFromPoint(x + width / 2 + dx, y + height / 2 + dy));
    return {
      width,
      height,
      corners: [-11.5, 11.5].every((dx) => inside(dx, -11.5) && inside(dx, 11.5)),
    };
  });
  const { findings } = await axeFindings(page);
  const sizes = findings.filter((rule) => rule.id.startsWith("target-size"));
  assert.ok(
    target.width >= 24 && target.height >= 24 && target.corners,
    JSON.stringify({ target, sizes }),
  );
  assert.deepEqual(sizes, []);
}

/** The names of the pictures the box holds, in their order. */
export const held = (page: Page, say: Say): Promise<string[]> =>
  page
    .getByRole("list", { name: say("composer.pictures") })
    .getByRole("img")
    .evaluateAll((pictures) => pictures.map((picture) => picture.getAttribute("alt") ?? ""));

/** Waits until the box holds `count` pictures, the last of them drawn. */
export const holds = (page: Page, say: Say, count: number): Promise<void> =>
  shownWhen(
    page,
    ({ name, many }) => {
      const strip = [...document.querySelectorAll("ul")].find(
        (list) => list.getAttribute("aria-label") === name,
      );
      const drawn = [...(strip?.querySelectorAll("img") ?? [])].filter(
        (picture) => picture.naturalWidth > 0,
      );
      return strip?.querySelectorAll("li").length === many && drawn.length === many;
    },
    { name: say("composer.pictures"), many: count },
    { timeout: STEP_MS },
  );

/** Waits for the line that says why a picture was not attached, and gives its words. */
export async function refusal(page: Page, words: string): Promise<void> {
  await shown(page.locator("[data-part=attach-refused]").getByText(words, { exact: true }), {
    timeout: STEP_MS,
  });
}

/** The pictures of the person's messages in the feed, each once its picture is drawn. */
export const feedPictures = (page: Page): Promise<{ name: string; drawn: boolean }[][]> =>
  page.locator("[data-part=pictures]").evaluateAll((groups) =>
    Promise.all(
      groups.map((group) =>
        Promise.all(
          [...group.querySelectorAll("img")].map(async (picture) => {
            await picture.decode();
            return { name: picture.alt, drawn: picture.naturalWidth > 0 };
          }),
        ),
      ),
    ),
  );
