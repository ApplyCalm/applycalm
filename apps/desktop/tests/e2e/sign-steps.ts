// The steps of the sidebar's signs: a page's row with its sign, the rows of the applications, and a
// status the person sets on one whose agent stopped.
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import { shown, STEP_MS } from "./app.ts";
import type { Say } from "./messages.ts";
import { until } from "./until.ts";

const pages = (page: Page, say: Say) =>
  page.getByRole("navigation", { name: say("frame.navigation"), exact: true });

export const pageRow = (page: Page, say: Say, id: string) =>
  pages(page, say).getByRole("link", { name: say(`frame.${id}`), exact: true });

/** The sign of one page's row. A count that leads somewhere is a link of its own beside the row. */
export const signOf = (page: Page, say: Say, id: string) =>
  pages(page, say)
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: say(`frame.${id}`), exact: true }) })
    .locator("[data-sign]");

/** The sign of one page's row, which a pointer names and a screen reader hears after the name. */
export async function signIs(page: Page, say: Say, id: string, words: string) {
  const row = pageRow(page, say, id);
  await shown(signOf(page, say, id), { timeout: STEP_MS });
  assert.equal(await row.getAttribute("title"), words);
  const described = await row.evaluate(
    (link) => document.getElementById(link.getAttribute("aria-describedby") ?? "")?.textContent,
  );
  assert.equal(described, words);
}

export const signs = (page: Page, say: Say, id: string) => signOf(page, say, id).count();

export const goTo = (page: Page, address: string) =>
  page.evaluate((to) => {
    location.hash = to;
  }, address);

export const working = (page: Page) => page.locator("[data-part=sidebar] nav[aria-labelledby]");
export const listed = (page: Page, id: string) => page.locator(`main a[href$="workspace/${id}"]`);

/** What waits on the person in words: how many need them, and how many they only submit. */
export const waitsOf = (say: Say, asks: 1 | 2 = 2, ready: 1 | 2 = 1) =>
  say("frame.signs.both", {
    asking: say(`frame.signs.needYou_${asks === 1 ? "one" : "other"}`, {
      applications: String(asks),
    }),
    submits: say(`frame.signs.ready_${ready === 1 ? "one" : "other"}`, {
      applications: String(ready),
    }),
  });

/** Sets a status on `role`, whose agent stopped, which its header, its rows and the count follow. */
export async function choosesStatus(page: Page, say: Say, role: string) {
  const row = working(page).getByRole("link", { name: role });
  await row.click();
  const header = page.locator("[data-part=agent] header");
  for (const [status, ...counts] of [
    ["inProgress", 1, 1],
    ["ready", 1, 2],
  ] as const) {
    await header.locator("[data-part=status]").click();
    await page.getByRole("option", { name: say(`status.${status}`), exact: true }).click();
    const words = waitsOf(say, ...counts);
    const sign = pageRow(page, say, "applications");
    await until(words, async () => (await sign.getAttribute("title")) === words || undefined);
    await signIs(page, say, "applications", words);
    await shown(header.getByText(say(`status.${status}`), { exact: true }));
    assert.equal(await row.locator("[data-next]").count(), status === "ready" ? 1 : 0);
    assert.equal(await row.getByText(say("waiting.short.stopped"), { exact: true }).count(), 0);
  }
}
