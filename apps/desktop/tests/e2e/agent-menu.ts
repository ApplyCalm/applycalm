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
  /** What the button says after it, where the fallback agent takes the place of one at its limit. */
  readonly shows?: string;
}

/** Picks the model whose row says `model`, and a level of it, then closes the menu. */
export async function pickAgent(page: Page, model: string, pick: Pick = {}) {
  const { account, level, shows = model } = pick;
  const popup = popupOf(page);
  // Settings leads to the message box with its menu open.
  if (!(await popup.isVisible())) await agentPicker(page).click();
  if (account !== undefined)
    await popup
      .locator("[data-part=agent-providers]")
      .getByRole("button", { name: new RegExp(account) })
      .click();
  const row = popup.getByRole("option").filter({ has: page.getByText(model, { exact: true }) });
  await row.first().click({ timeout: STEP_MS });
  await shown(agentPicker(page).filter({ hasText: shows }), { timeout: STEP_MS });
  if (level !== undefined) {
    await popup.getByRole("radio", { name: level, exact: true }).click();
    await shown(agentPicker(page).filter({ hasText: level }), { timeout: STEP_MS });
  }
  await page.keyboard.press("Escape");
  await shown(popup, { state: "hidden" });
}

/** Picks the person's own Codex on a computer that has none, so no model of it is listed. */
export const pickCodex = (page: Page, say: Say) =>
  pickAgent(page, say("settings.providers.modelDefault"), { shows: say("composer.ownCodex") });

/** The row of a provider's page that says whether new applications start with it. */
export const runsRow = (page: Page) => page.locator("[data-part=provider-detail] [data-part=runs]");

/** Puts the provider of the page in the agent menu, where its row then leads to the message box. */
export async function addToMenu(page: Page, say: Say) {
  const add = { name: say("settings.providers.keep"), exact: true };
  const waits = page.locator("[aria-disabled=false]");
  // The button waits, still in place, while the models are checked anew.
  await runsRow(page).getByRole("button", add).and(waits).click();
  const lead = { name: say("settings.providers.runsOpen"), exact: true };
  await shown(runsRow(page).getByRole("link", lead).and(page.locator(":focus")));
}

/** The provider or setup whose models the open menu shows. */
export const browsed = (page: Page) =>
  popupOf(page).locator("[data-part=agent-providers] button[aria-pressed=true]");

/** Goes from a provider's page to the message box, whose menu opens at that provider's models. */
export async function toMessageBox(page: Page, say: Say, provider: string) {
  await runsRow(page)
    .getByRole("link", { name: say("settings.providers.runsOpen"), exact: true })
    .click();
  await shown(page.locator("[data-part=provider-detail]"), { state: "detached" });
  await shown(browsed(page).and(page.getByRole("button", { name: provider, exact: true })), {
    timeout: STEP_MS,
  });
}
