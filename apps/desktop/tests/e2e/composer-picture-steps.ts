import assert from "node:assert/strict";
import { after } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { shown } from "./app.ts";
import { IMPORT_TURN, FIT_TURN, fitCard, importCvs } from "./fit-steps.ts";
import { firstTurnCalls, send, shownId, siteCard } from "./job-steps.ts";
import type { Say } from "./messages.ts";
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const TAILOR_TURN = { calls: [{ name: "ac_resume_propose_diff", arguments: { patches: [] } }] };
export const TURNS = [IMPORT_TURN, { calls: firstTurnCalls(FORM) }, FIT_TURN, TAILOR_TURN];
export const WORDS = {
  en: "The form asks this. What should I answer?",
  ar: "يسأل النموذج هذا السؤال. بماذا أجيب؟",
};
/** A PDF by its first bytes, which is no picture. */
export const PDF = {
  name: "cv.pdf",
  type: "application/pdf",
  bytes: [...Buffer.from("%PDF-1.7\n")],
};

export const field = (page: Page, say: Say) =>
  page.getByRole("textbox", { name: say("composer.label") });
export const sendButton = (page: Page, say: Say) =>
  page.getByRole("button", { name: say("composer.send") });

/** Sends the job link and waits for the site card, where the box takes no picture yet. */
export async function toSiteCard(page: Page, say: Say) {
  await importCvs(page);
  await send(page, say, LINK);
  return siteCard(page, say, FORM);
}

/** Goes on to the fit card, where the box takes pictures. */
export async function toFit(page: Page, say: Say): Promise<void> {
  const card = await toSiteCard(page, say);
  await card.getByRole("button", { name: say("site.confirm") }).click();
  await fitCard(page, say);
}

/** The messages the application the page shows keeps, each with the names of its pictures. */
export const kept = async (page: Page) => {
  const view = await page.evaluate((id) => window.applycalm.getJob(id), shownId(page));
  return view.messages.map(({ text, pictures }) => [text, pictures.map(({ name }) => name)]);
};

export async function tailorInReach(page: Page, say: Say) {
  const tailor = page.locator("[data-part=feed]").getByRole("button", { name: say("fit.tailor") });
  await tailor.evaluate((button) => button.scrollIntoView({ block: "nearest" }));
  // The design review reads the page at this size, and the button is measured once it is at rest.
  await shown(tailor);
  const inReach = await tailor.evaluate((button) => {
    const room = button.closest("[data-part=feed]")?.getBoundingClientRect();
    const own = button.getBoundingClientRect();
    return room !== undefined && own.top >= room.top && own.bottom <= room.bottom;
  });
  assert.equal(inReach, true, "the box leaves no room in the feed for Tailor and fill");
}
