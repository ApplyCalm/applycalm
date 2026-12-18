import { mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { shown, STEP_MS } from "./app.ts";
import type { Say } from "./messages.ts";

// A file in place of the attachments directory prevents the next read of this job.
export function blockAttachments(folder: string, id: string) {
  const pictures = join(folder, "workspace", "attachments");
  mkdirSync(pictures, { recursive: true });
  const file = join(pictures, id);
  writeFileSync(file, "", { flag: "wx" });
  return () => unlinkSync(file);
}

export async function failRefresh(page: Page, say: Say, id: string) {
  const failed = page.waitForEvent("pageerror", { timeout: STEP_MS });
  await page.evaluate(
    (application) => window.applycalm.setPinned({ application, pinned: true }),
    id,
  );
  await failed;
  await shown(page.getByText(say("workspace.refreshFailed"), { exact: true }));
}
