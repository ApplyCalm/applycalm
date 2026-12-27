// The agent new applications and CV imports start with, for a test that starts an import by itself.
import type { Page } from "playwright-core";
import { defaultAgent } from "../../src/shared/fallback.ts";

export const usualAgent = async (page: Page) =>
  defaultAgent(await page.evaluate(async () => (await window.applycalm.getSettings()).settings));
