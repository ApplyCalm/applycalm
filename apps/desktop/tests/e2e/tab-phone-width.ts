// What tab-host.ts runs for phone-width.e2e.ts: a tab at the size of the phone that holds it, and
// at its own again, with all its page keeps (ARCHITECTURE §8).
import { writeFileSync } from "node:fs";
import type { WebContents } from "electron";
import { inPhoneTab, type PhoneTab, SIZE, tellFocus } from "./tab-phone.ts";
import { inPage, type Run } from "./tab-press.ts";

const PHONE = { width: 390, height: 700 };
const WORDS = "Mira صباح 大阪";

/** The page's size, what the person typed, and whether it is still the document they typed in. */
const pageNow = (page: WebContents) =>
  inPage(page, "[innerWidth, innerHeight, document.querySelector('#first_name').value, typed]");

async function widths({ page, controls }: PhoneTab) {
  await tellFocus(page);
  await inPage(
    page,
    `document.querySelector("#first_name").value = ${JSON.stringify(WORDS)}; window.typed = true; null`,
  );
  const pane = { x: 0, y: 0, ...SIZE };
  const seen: Record<string, unknown> = { before: await pageNow(page) };
  const step = async (name: string, change: () => void) => {
    change();
    // The page hears its new size as it draws.
    await tellFocus(page);
    seen[name] = await pageNow(page);
  };
  await step("held", () => controls.sizeFor(page.id, PHONE));
  await step("putAway", () => controls.place(undefined));
  await step("wider", () => controls.sizeFor(page.id, { width: 600, height: 500 }));
  await step("backAway", () => controls.sizeFor(page.id, undefined));
  await step("placed", () => controls.place(pane));
  await step("zoomed", () => {
    page.setZoomFactor(1.25);
    controls.sizeFor(page.id, { width: 360, height: 300 });
  });
  await step("back", () => {
    controls.sizeFor(page.id, undefined);
    page.setZoomFactor(1);
  });
  // A tab no phone holds, and one that is gone, change nothing.
  await step("others", () => controls.sizeFor(page.id + 1000, PHONE));
  return seen;
}

export async function phoneWidthOfTab({ page: address, result }: Run): Promise<void> {
  const seen = await inPhoneTab({ address, place: "never-shown", reader: "nobody" }, widths);
  writeFileSync(result, JSON.stringify(seen));
}
