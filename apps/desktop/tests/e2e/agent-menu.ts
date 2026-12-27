// The agent menu of a message box, or of the import's page, as a person picks in it.
import type { Page } from "playwright-core";
import { shown, STEP_MS } from "./app.ts";
import type { Say } from "./messages.ts";

export const agentPicker = (page: Page) => page.locator("[data-part=agent-picker]");
const popupOf = (page: Page) => page.locator("[data-part=agent-popup]");

interface Pick {
  /** A setup the person added, whose own models it lists. */
  readonly account?: string;
  readonly level?: string;
}

/** Picks the model whose row says `model`, and a level of it, then closes the menu. */
export async function pickAgent(page: Page, model: string, { account, level }: Pick = {}) {
  await agentPicker(page).click();
  const popup = popupOf(page);
  if (account !== undefined)
    await popup
      .locator("[data-part=agent-providers]")
      .getByRole("button", { name: new RegExp(account) })
      .click();
  const row = popup.getByRole("option").filter({ has: page.getByText(model, { exact: true }) });
  await row.first().click({ timeout: STEP_MS });
  await shown(agentPicker(page).filter({ hasText: model }), { timeout: STEP_MS });
  if (level !== undefined) {
    await popup.getByRole("radio", { name: level, exact: true }).click();
    await shown(agentPicker(page).filter({ hasText: level }), { timeout: STEP_MS });
  }
  await page.keyboard.press("Escape");
  await shown(popup, { state: "hidden" });
}

/** The row of a provider's page that says whether new applications start with it. */
export const runsRow = (page: Page) => page.locator("[data-part=provider-detail] [data-part=runs]");

/** Puts the provider of the page in the agent menu, where the row that says so leads. */
export async function addToMenu(page: Page, say: Say) {
  const lead = { name: say("settings.providers.runsToMenu"), exact: true };
  await runsRow(page).getByRole("button", lead).click();
  const add = page.getByRole("button", { name: say("settings.providers.keep"), exact: true });
  await shown(add.and(page.locator(":focus")));
  // The button waits, still in place, while the models are checked anew.
  await shown(add.and(page.locator("[aria-disabled=false]")));
  await page.keyboard.press("Enter");
}

/** Goes from a provider's page to the message box where the person picks it. */
export async function toMessageBox(page: Page, say: Say) {
  await runsRow(page)
    .getByRole("link", { name: say("settings.providers.runsOpen"), exact: true })
    .click();
  await shown(page.locator("[data-part=provider-detail]"), { state: "detached" });
  await shown(agentPicker(page), { timeout: STEP_MS });
}
