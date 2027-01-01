// Where Find jobs has less to give, in the real app (ARCHITECTURE §6.6): a list a script draws, a
// private page, no CV, a usage limit, a job nobody compared, ten ticks and a search removed. The AI
// is a scripted stand-in, and every site is a made-up page of this computer (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts find-jobs-edges
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startedSites, startFormServer } from "../forms/server.ts";
import {
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  shownAt,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import {
  DRAWN,
  findHere,
  jobRow,
  judgedTurn,
  listCard,
  listedTurn,
  MANY,
  openList,
  personOf,
  pressAndAgree,
  savePerson,
  scriptTurns,
  SITE,
} from "./find-jobs-steps.ts";
import { addCvFiles, attachmentShot, importCvs, importTurn } from "./fit-steps.ts";
import { toldTasks } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { goTo } from "./sign-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/find-jobs");
mkdirSync(shots, { recursive: true });

const listAt = (page: Parameters<typeof forms.pageUrl>[0]) =>
  forms.pageUrl(page).replace("127.0.0.1", SITE);
startedSites.push(new URL(listAt("jobs-en")).origin);
const main = (page: Page) => page.locator("main");
const button = (page: Page, name: string) => main(page).getByRole("button", { name, exact: true });

/** With no CV nothing starts, and the ticks are there still when the person comes back. */
async function needsCv(page: Page, say: Say) {
  const list = new URL(page.url()).hash;
  await jobRow(page, "Map Tiles Engineer").getByRole("checkbox").click();
  await main(page).locator("footer").getByRole("button").click();
  const dialog = page.getByRole("dialog");
  await shown(dialog.getByText(say("findJobs.start.noCv")));
  assert.ok(await dialog.getByRole("button", { name: say("findJobs.start.yes") }).isDisabled());
  await attachmentShot(page, join(shots, "en-dark-no-cv.png"));
  await dialog.getByRole("link", { name: say("findJobs.state.addCv") }).click();
  // Adding it from the list leads back to the list, with the tick still there.
  await shownAt(page, new RegExp(`#cv/import/${list.slice(1)}$`, "u"));
  await addsCv(page, say);
  await shownAt(page, new RegExp(`${list}$`, "u"));
  await shown(jobRow(page, "Map Tiles Engineer").getByRole("checkbox", { checked: true }));
}

/** The import goes on while the person looks at their CVs, and is saved once they came back. */
async function addsCv(page: Page, say: Say) {
  await addCvFiles(page);
  await goTo(page, "#cv");
  await main(page)
    .getByRole("link", { name: say("import.elsewhereOpen"), exact: true })
    .click();
  await shownAt(page, /#cv\/import$/u);
  await button(page, say("import.save")).click();
}

/** The list's own menu is the one of its folder. Removing says that its jobs go too. */
async function removes(page: Page, say: Say) {
  const name = say("searches.actions", { name: "Openings at Kestrel Maps" });
  await main(page).getByRole("button", { name, exact: true }).click();
  const menu = page.getByRole("dialog");
  await shown(menu.getByRole("option", { name: say("searches.list"), exact: true }));
  await attachmentShot(page, join(shots, "en-dark-menu.png"));
  await menu.getByRole("option", { name: say("searches.remove"), exact: true }).click();
  const asks = page.getByRole("alertdialog");
  await shown(asks.getByText(say("searches.removeJobs_other", { n: "3" }), { exact: true }));
  await attachmentShot(page, join(shots, "en-dark-remove.png"));
  await asks.getByRole("button", { name: say("searches.removeYes"), exact: true }).click();
  await shownAt(page, /#find$/u);
}

/** Settings takes the yes to a site back, and the next press asks for it again. */
async function asksOnceMore(page: Page, say: Say) {
  const list = new URL(page.url()).hash;
  // The card's link opens Settings at the sites.
  await page.goto("applycalm://app/index.html#settings/browser/sites");
  const site = page.getByText(new RegExp(`^${SITE}:\\d+$`, "u"));
  await shown(site);
  await attachmentShot(page, join(shots, "en-dark-settings.png"));
  await page.getByRole("button", { name: say("settings.sites.revoke"), exact: true }).click();
  await shown(site, { state: "detached" });
  await page.goto(`applycalm://app/index.html${list}`);
  await shown(page.locator("[data-part=find-here]:not(:disabled)"), { timeout: STEP_MS });
  await findHere(page, say).click();
  await shown(listCard(page).getByRole("heading", { name: new RegExp(SITE, "u") }));
}

void test(
  "a list drawn by script is read, a private page is not, and a list stays after a restart",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const userData = freshFolder("find-jobs-drawn");
    scriptTurns(userData, [listedTurn(DRAWN, []), judgedTurn(DRAWN), importTurn("en")]);
    const settings = { language: "en", appearance: "dark" } as const;
    const app = await startApp(userData, settings, { siteHere: SITE });
    try {
      const { page } = app;
      await setPageSize(page, { width: 1280, height: 760 });
      await savePerson(page, "en");
      await page.goto("applycalm://app/index.html#find/new");
      await openList(page, say, listAt("account"));
      await findHere(page, say).click();
      await shown(page.getByRole("alert").filter({ hasText: say("findJobs.here.private") }));
      await attachmentShot(page, join(shots, "en-dark-private.png"));
      await openList(page, say, listAt("jobs-drawn"));
      await pressAndAgree(page, say);
      await shown(jobRow(page, "Map Tiles Engineer").getByText("Asks for Rust"), {
        timeout: STEP_MS,
      });
      await attachmentShot(page, join(shots, "en-dark-drawn.png"));
      await needsCv(page, say);
    } finally {
      await app.close();
    }
    const again = await startApp(userData, undefined, { siteHere: SITE });
    try {
      const { page } = again;
      await page
        .locator("[data-part=sidebar]")
        .getByRole("link", { name: say("frame.find") })
        .click();
      await main(page)
        .getByRole("link", { name: /Openings at Kestrel Maps/u })
        .click();
      await shown(jobRow(page, "Map Tiles Engineer"), { timeout: STEP_MS });
      await button(page, say("findJobs.look.page")).click();
      const address = page.getByRole("textbox", { name: say("browser.address") });
      await shown(page.locator("[data-part=find-here]:not(:disabled)"), { timeout: STEP_MS });
      assert.equal(await address.inputValue(), listAt("jobs-drawn"));
      // The page is on show now, so nothing offers to open it.
      await shown(button(page, say("findJobs.look.page")), { state: "detached" });
      assert.equal(toldTasks(userData).length, 3);
      await asksOnceMore(page, say);
      await listCard(page)
        .getByRole("button", { name: say("findJobs.site.no") })
        .click();
      await removes(page, say);
    } finally {
      await again.close();
    }
  },
);

/** Starts a search for `words` whose list the person opens on a site, so the web is not searched. */
async function searches(page: Page, say: Say, words: string) {
  await goTo(page, "#find");
  // The pay of the profile goes along with the words, once the page has read the profile.
  const chips = main(page).getByRole("list", { name: say("findJobs.yours") });
  await shown(chips.getByText(personOf("en").roles[0] ?? "", { exact: true }));
  await main(page).getByRole("textbox").first().fill(words);
  await button(page, say("findJobs.siteOpen")).click();
  await shown(main(page).getByRole("heading", { name: say("findJobs.state.newTitle") }));
}

const searchRow = (page: Page, name: string) =>
  main(page).getByRole("listitem").filter({ hasText: name });

/** Each search says how it ended, and starts with what the person wrote. */
async function searchesSay(page: Page, say: Say) {
  await searches(page, say, "Map designer");
  await openList(page, say, listAt("jobs-drawn"));
  await findHere(page, say).click();
  await shown(main(page).getByText(say("findJobs.state.limit"), { exact: true }), {
    timeout: STEP_MS,
  });
  await searches(page, say, "Illustrator");
  await goTo(page, "#find");
  await shown(searchRow(page, "Map designer").getByText(say("findJobs.cutShort")));
  await shown(searchRow(page, "Illustrator").getByText(say("findJobs.notYet")));
}

/** A search is removed from its row once the person said yes, and no other one goes. */
async function removesThere(page: Page, say: Say) {
  const row = searchRow(page, "Illustrator");
  const asks = page.getByRole("alertdialog");
  for (const answer of ["commands.cancel", "searches.removeYes"]) {
    await row.locator("button[aria-haspopup=dialog]").click();
    await shown(asks.getByText("Illustrator"));
    await asks.getByRole("button", { name: say(answer), exact: true }).click();
    await shown(asks, { state: "detached" });
    if (answer === "commands.cancel") assert.equal(await row.count(), 1);
  }
  await shown(row, { state: "detached" });
  await shown(searchRow(page, "Map designer"));
}

/** The limit's line names the time it resets at. */
async function saysWhen(page: Page, say: Say) {
  const [start = "", end = ""] = say("findJobs.state.limitAt", { when: "|" }).split("|");
  const line = main(page).getByText(start);
  await shown(line, { timeout: STEP_MS });
  const words = (await line.textContent()) ?? "";
  // The day and the words of the time follow this computer's zone, so only its hour is read.
  assert.ok(words.startsWith(start) && words.endsWith(end), words);
  assert.match(words.slice(start.length, words.length - end.length), /\d:\d\d/u);
}

void test("a look that ends early keeps what it found and offers a way on", LIMIT, async () => {
  const say = messagesOf("en");
  const userData = freshFolder("find-jobs-ends");
  const limitAt = { said: "You've hit your usage limit. Try again later." };
  scriptTurns(userData, [
    listedTurn([], []),
    listedTurn(DRAWN, []),
    { calls: [], limitAt },
    {
      calls: [],
      limitAt: { ...limitAt, resetsAt: new Date(Date.now() + 7_200_000).toISOString() },
    },
    judgedTurn(DRAWN),
    // The person's own words, and the pay of the profile, which they don't switch off.
    listedTurn(DRAWN, ["unknown", "unknown"]),
    { calls: [], limitAt },
  ]);
  const settings = { language: "en", appearance: "light" } as const;
  const app = await startApp(userData, settings, { siteHere: SITE });
  const { page } = app;
  const notice = (words: Parameters<Say>[0]) => main(page).getByText(say(words), { exact: true });
  const picture = (name: string) => attachmentShot(page, join(shots, `en-light-ends-${name}.png`));
  try {
    await setPageSize(page, { width: 1280, height: 760 });
    await page.goto("applycalm://app/index.html#find/new");
    await openList(page, say, listAt("jobs-drawn"));
    await pressAndAgree(page, say);
    await shown(notice("findJobs.state.noListTitle"), { timeout: STEP_MS });
    await picture("no-list");
    await button(page, say("findJobs.tryAgain")).click();
    // The list is kept while the profile has no work to compare it with.
    await shown(notice("findJobs.state.noProfileTitle"), { timeout: STEP_MS });
    await shown(jobRow(page, "Map Tiles Engineer"));
    await shown(main(page).getByRole("link", { name: say("findJobs.state.addCv") }));
    await picture("no-profile");
    await savePerson(page, "en");
    // Comparing is offered once the profile has work.
    assert.equal(await button(page, say("findJobs.state.compare")).count(), 0);
    const list = new URL(page.url()).hash;
    await goTo(page, "#find");
    await shown(main(page).getByRole("link", { name: /Openings at Kestrel Maps/u }));
    await goTo(page, list);
    await button(page, say("findJobs.state.compare")).click();
    await shown(notice("findJobs.state.limit"), { timeout: STEP_MS });
    await shown(jobRow(page, "Map Tiles Engineer"));
    // Another agent is picked right there.
    await shown(main(page).locator("[data-part=run-fixes] [data-part=agent-picker]"));
    await picture("limit");
    await button(page, say("findJobs.tryAgain")).click();
    await saysWhen(page, say);
    await picture("limit-time");
    await button(page, say("findJobs.tryAgain")).click();
    await shown(jobRow(page, "Map Tiles Engineer").getByText("Asks for Rust"), {
      timeout: STEP_MS,
    });
    await searchesSay(page, say);
    await picture("searches");
    await removesThere(page, say);
    assert.equal(toldTasks(userData).length, 7);
  } finally {
    await app.close();
  }
});

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
const WINDOW: Box = { x: 0, y: 0, width: 1280, height: 760 };
const holdsBox = (room: Box, box: Box): boolean =>
  box.x >= room.x &&
  box.y >= room.y &&
  box.x + box.width <= room.x + room.width &&
  box.y + box.height <= room.y + room.height;

/** The one yes to ten jobs scrolls their lines, with its buttons in view. */
async function asksForTen(page: Page, say: Say) {
  await main(page).locator("footer").getByRole("button").click();
  const lines = page.getByRole("dialog").getByRole("list", { name: say("findJobs.start.list") });
  await shown(lines);
  assert.equal(await lines.getByRole("listitem").count(), 10);
  assert.ok(await lines.evaluate((list) => list.scrollHeight > list.clientHeight));
  const dialog = page.getByRole("dialog");
  const room = await dialog.boundingBox();
  assert.ok(room !== null);
  for (const key of ["findJobs.start.yes", "findJobs.start.cancel"]) {
    const box = await dialog.getByRole("button", { name: say(key), exact: true }).boundingBox();
    assert.ok(box !== null && holdsBox(room, box) && holdsBox(WINDOW, box), JSON.stringify(box));
  }
}

void test("ten jobs can be ticked, and one nobody compared stands apart", LIMIT, async () => {
  const say = messagesOf("en");
  const userData = freshFolder("find-jobs-many");
  // The turn that compares leaves the last job out.
  scriptTurns(userData, [importTurn("en"), listedTurn(MANY, []), judgedTurn(MANY.slice(0, -1))]);
  const settings = { language: "en", appearance: "light" } as const;
  const app = await startApp(userData, settings, { siteHere: SITE });
  const { page } = app;
  const picture = (name: string) => attachmentShot(page, join(shots, `en-light-${name}.png`));
  try {
    await setPageSize(page, { width: 1280, height: 760 });
    await importCvs(page);
    await page.goto("applycalm://app/index.html#find/new");
    await openList(page, say, `${listAt("jobs-drawn")}?many`);
    await pressAndAgree(page, say);
    const open = main(page).getByRole("region", { name: say("findJobs.look.open") });
    await shown(button(page, say("findJobs.state.compare")), { timeout: STEP_MS });
    await shown(open.locator("[data-part=found-job]"));
    await picture("not-compared");
    const boxes = main(page).locator("[data-part=found-job]").getByRole("checkbox");
    assert.equal(await boxes.count(), 12);
    for (const at of Array.from({ length: 10 }, (_, each) => each)) await boxes.nth(at).click();
    await shown(
      main(page).getByText(say("findJobs.look.chosenMost", { n: "10" }), { exact: true }),
    );
    assert.ok(await boxes.nth(10).isDisabled());
    await picture("ten-chosen");
    await asksForTen(page, say);
    await picture("yes-ten");
    await page.keyboard.press("Escape");
    await shown(page.getByRole("dialog"), { state: "detached" });
    await setPageSize(page, { width: 900, height: 700 });
    await shown(main(page).locator("footer").getByRole("button"));
    await picture("narrow");
  } finally {
    await app.close();
  }
});

after(() => {
  neverInFront();
});
