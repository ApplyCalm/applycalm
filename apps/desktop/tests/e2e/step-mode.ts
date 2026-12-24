import type { Page } from "playwright-core";
import { shown } from "./app.ts";
import type { Say } from "./messages.ts";

/** The control that names whether the agent asks before each step, in the box or in Settings. */
export const stepPicker = (page: Page) => page.locator("[data-part=step-mode]");

export const modeList = (page: Page) => page.locator("[data-part=picker]");

/** What the control says of the mode in hand. */
export const labelOf = (say: Say, mode: "ask" | "fill") =>
  say("stepMode.label", { mode: say(mode === "ask" ? "stepMode.ask" : "stepMode.fill") });

/** Picks `mode` in the control the page shows, and waits until it names that mode. */
export async function pickMode(page: Page, say: Say, mode: "ask" | "fill"): Promise<void> {
  await stepPicker(page).click();
  const name = say(mode === "ask" ? "stepMode.ask" : "stepMode.fill");
  await modeList(page).getByRole("option").filter({ hasText: name }).click();
  await shown(page.getByRole("combobox", { name: labelOf(say, mode), exact: true }));
}
