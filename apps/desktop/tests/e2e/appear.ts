import type { Page } from "playwright-core";
import { STEP_MS } from "./app.ts";
import { shownWhen } from "./shown.ts";

/** Switches the running app to `appearance`, as Settings does, once its page draws in it. */
export async function appearIn(page: Page, appearance: "light" | "dark"): Promise<void> {
  await page.evaluate(
    (chosen) => window.applycalm.changeSettings({ appearance: chosen }),
    appearance,
  );
  await shownWhen(
    page,
    ({ scheme }) => matchMedia(`(prefers-color-scheme: ${scheme})`).matches,
    { scheme: appearance },
    { timeout: STEP_MS },
  );
}
