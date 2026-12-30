// Whether a page asks for a password, so ApplyCalm reads no list of jobs there (ARCHITECTURE §6.6).
import type { Frame, Page } from "playwright-core";

/** Whether `frame` and each it stands in show, so a person sees what it asks for. */
async function inSight(frame: Frame): Promise<boolean> {
  const parent = frame.parentFrame();
  if (parent === null) return true;
  const element = await frame.frameElement();
  try {
    if (!(await element.isVisible())) return false;
  } finally {
    await element.dispose();
  }
  return inSight(parent);
}

/** Whether `tab` asks for a password, in itself or in a frame, as a read takes the words of both. */
export async function asksPassword(tab: Page): Promise<boolean> {
  for (const frame of tab.frames()) {
    const fields = frame.locator('input[type="password"]').filter({ visible: true });
    if ((await fields.count()) > 0 && (await inSight(frame))) return true;
  }
  return false;
}
