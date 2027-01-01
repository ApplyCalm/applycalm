// The job scout in the real app (ARCHITECTURE §6.4): the new jobs of followed employers, the words
// that limit them, Start and Dismiss, and the two ways to follow and the one to stop. A local
// server stands for the systems, so no live list is ever asked for (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { isolated } from "../../src/renderer/format.ts";
import {
  assertNoErrorsLogged,
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { followedBefore, SENT_ROLE, standInSystems, type Systems } from "./job-scout-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { goTo } from "./sign-steps.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/job-scout");
mkdirSync(shots, { recursive: true });

interface Looking {
  readonly page: Page;
  readonly say: Say;
  readonly systems: Systems;
  readonly picture: (name: string) => Promise<unknown>;
}

const main = (page: Page) => page.locator("main");
const employer = (page: Page, name: string) => main(page).getByRole("region", { name });
const jobs = (page: Page, name: string) => employer(page, name).getByRole("listitem");
const button = (page: Page, name: string) => main(page).getByRole("button", { name, exact: true });
const dialogButton = (page: Page, name: string) =>
  page.getByRole("dialog").getByRole("button", { name, exact: true });
const holdsFocus = (row: Element) => row.contains(document.activeElement);

/** The start reads each list due once, and the Applications page says how many jobs are new. */
async function found({ page, say, systems, picture }: Looking) {
  await goTo(page, "#applications");
  const open = main(page).getByRole("button", { name: new RegExp(say("employers.title"), "u") });
  await shown(open.filter({ hasText: /15|١٥/u }));
  await picture("applications");
  await open.click();
  await shown(jobs(page, "Orchard Lane").first());
  await shown(employer(page, "Millpond").getByText(/Ashby.*ApplyCalm/u));
  assert.equal(await jobs(page, "Orchard Lane").count(), 10);
  assert.equal(await jobs(page, "Kestrel Maps").count(), 2);
  assert.equal(await jobs(page, "Millpond").count(), 0);
  await picture("employers");
  await setPageSize(page, { width: 960, height: 640 });
  await shown(jobs(page, "Orchard Lane").first());
  await picture("employers-smallest");
  await setPageSize(page, { width: 1280, height: 800 });
  assert.equal(systems.lists().length, 3);
  for (const { headers } of systems.lists()) {
    assert.equal(headers.cookie, undefined);
    assert.equal(headers.authorization, undefined);
    assert.equal(headers.referer, undefined);
  }
}

/** All of a long list shows when asked for, and a dismissed job goes and stays away. */
async function dismissed({ page, say }: Looking) {
  const orchard = employer(page, "Orchard Lane");
  await orchard.getByRole("button", { name: /13|١٣/u }).click();
  await shown(jobs(page, "Orchard Lane").nth(12));
  // The button that showed them is gone, so the keyboard stands on the first job it brought in.
  assert.ok(await jobs(page, "Orchard Lane").nth(10).evaluate(holdsFocus));
  const [first] = await jobs(page, "Orchard Lane").allInnerTexts();
  await jobs(page, "Orchard Lane")
    .first()
    .getByRole("button", { name: new RegExp(`^${say("employers.dismiss")}`, "u") })
    .click();
  await shown(jobs(page, "Orchard Lane").nth(12), { state: "detached" });
  assert.ok(first !== undefined);
  assert.ok(!(await jobs(page, "Orchard Lane").allInnerTexts()).includes(first));
  // The keyboard stays in the list, on the same button of the row beside it.
  assert.ok(await jobs(page, "Orchard Lane").first().evaluate(holdsFocus));
}

/** Other words sift the jobs found already, and ask no system for anything. */
async function reworded({ page, say, systems, picture }: Looking) {
  const asked = systems.lists().length;
  const words = page.getByRole("dialog").getByRole("textbox");
  const change = employer(page, "Kestrel Maps").getByRole("button", {
    name: say("employers.changeWords"),
  });
  await change.click();
  await shown(words);
  await picture("words");
  await words.fill("pilot");
  await dialogButton(page, say("employers.save")).click();
  await shown(employer(page, "Kestrel Maps").getByText(say("employers.noMatch")));
  await picture("no-match");
  await change.click();
  await shown(words);
  await words.fill("vienna");
  await dialogButton(page, say("employers.save")).click();
  await shown(jobs(page, "Kestrel Maps").filter({ hasText: "Office Manager" }));
  assert.equal(await jobs(page, "Kestrel Maps").count(), 1);
  assert.equal(systems.lists().length, asked);
}

/** An address of no such list says which ones work. A right one is followed and read once. */
async function followed({ page, say, systems, picture }: Looking) {
  await button(page, say("employers.follow")).click();
  const dialog = page.getByRole("dialog");
  const address = dialog.getByRole("textbox", { name: say("employers.address") });
  await shown(address);
  await picture("follow");
  assert.ok(await dialogButton(page, say("employers.followYes")).isDisabled());
  await address.fill("https://jobs.example.com/harbour-tools");
  await dialogButton(page, say("employers.followYes")).click();
  await shown(dialog.getByText(say("employers.unknown")));
  await picture("follow-unknown");
  await address.fill("https://job-boards.greenhouse.io/harbour-tools/jobs/4001");
  await dialogButton(page, say("employers.followYes")).click();
  await shown(employer(page, "Harbour Tools").getByText(say("employers.noNew")));
  assert.equal(systems.lists().filter(({ path }) => path.includes("harbour-tools")).length, 1);
  // It stands first and in view, though the page was scrolled down before.
  const first = main(page).getByRole("region").first();
  await shown(first.filter({ hasText: "Harbour Tools" }));
  const top = (await first.boundingBox())?.y ?? -1;
  assert.ok(top > 0 && top < 400, `The employer just followed stands at ${String(top)}`);
  await picture("followed");
}

/** The record of an application follows its employer, whose list the page then shows. */
async function followedFromRecord({ page, say, picture }: Looking) {
  await goTo(page, "#applications");
  await main(page)
    .getByRole("link", { name: new RegExp(SENT_ROLE, "u") })
    .click();
  const record = page.locator("[data-part=record]");
  await shown(record.getByRole("button", { name: say("employers.followThis") }));
  await picture("record");
  await record.getByRole("button", { name: say("employers.followThis") }).click();
  await record.getByRole("button", { name: say("employers.showFollowed") }).click();
  await shown(employer(page, "Saltmarsh Books").getByText(say("employers.noNew")));
}

/** Stopping asks first, and takes the employer and its jobs off the page. */
async function stopped({ page, say, picture }: Looking) {
  await employer(page, "Millpond")
    .getByRole("button", { name: say("employers.stop") })
    .click();
  const ask = page.getByRole("alertdialog");
  await shown(ask.getByText(say("employers.stopReason")));
  await picture("stop");
  await ask.getByRole("button", { name: say("employers.stop"), exact: true }).click();
  await shown(employer(page, "Millpond"), { state: "detached" });
  // Its buttons are gone, so the keyboard stands on the page's own.
  await shown(main(page).locator("button:focus", { hasText: say("employers.follow") }));
}

/** Start opens a new application on the job's own page, and takes the job off the list. */
async function started({ page, say, systems }: Looking) {
  const planner = say("employers.startNamed", { title: isolated("Garden Planner") });
  // The page was left and opened again, so it shows the first ten once more.
  await employer(page, "Orchard Lane").getByRole("button", { name: /12|١٢/u }).click();
  await employer(page, "Orchard Lane").getByRole("button", { name: planner }).click();
  await shown(page.getByRole("heading", { level: 1 }).filter({ hasText: "Garden Planner" }));
  const kept = await page.evaluate(() => window.applycalm.listApplications());
  assert.deepEqual(
    kept.filter(({ role }) => role === "Garden Planner").map((row) => row.sourceUrl),
    [`${systems.origin}/boards.greenhouse.io/orchardlane/jobs/4001`],
  );
  await goTo(page, "#applications/employers");
  await shown(jobs(page, "Orchard Lane").first());
  assert.equal(await employer(page, "Orchard Lane").getByText("Garden Planner").count(), 0);
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language} ${appearance}, the person follows employers and starts on a job found`,
    LIMIT,
    async () => {
      const userData = freshFolder(`job-scout-${language}-${appearance}`);
      const systems = await standInSystems();
      await followedBefore(userData, systems.origin);
      const cue = { APPLYCALM_JOB_SYSTEMS: systems.origin };
      const app = await startApp(userData, { language, appearance }, cue);
      const { page } = app;
      const picture = (name: string) =>
        page.screenshot({ path: join(shots, `${name}-${language}-${appearance}.png`) });
      const looking = { page, say: messagesOf(language), systems, picture };
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await found(looking);
        await dismissed(looking);
        await reworded(looking);
        await followed(looking);
        await followedFromRecord(looking);
        await stopped(looking);
        await started(looking);
      } finally {
        await app.close();
        systems.close();
      }
      assertNoErrorsLogged(userData);
    },
  );

void test("with nobody followed the page says how to begin", LIMIT, async () => {
  const app = await startApp(freshFolder("job-scout-none"), {
    language: "en",
    appearance: "light",
  });
  try {
    await setPageSize(app.page, { width: 1280, height: 800 });
    await goTo(app.page, "#applications/employers");
    const say = messagesOf("en");
    await shown(main(app.page).getByText(say("employers.none")));
    await shown(main(app.page).getByText(say("employers.noneHint")));
    await shown(button(app.page, say("employers.follow")));
    await app.page.screenshot({ path: join(shots, "none-en.png") });
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
