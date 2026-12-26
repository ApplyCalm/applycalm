// A second click on Reload application lands where the reopened application's header has its links:
// to the job search it is in, and to the application it was copied from. It follows neither, until
// the pointer leaves that place. It keeps pictures in apps/desktop/dist/e2e/reload-second-click.
import assert from "node:assert/strict";
import { mkdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { DATABASE_FILE } from "@applycalm/core/storage";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { drawn } from "./find-steps.ts";
import { attachmentShot } from "./fit-steps.ts";
import { firstTurnCalls, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/reload-second-click");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8). The names are long enough to reach under the button.
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const SEARCH = {
  en: "Remote roles in maps, gardens and public transport",
  ar: "وظائف عن بعد في الخرائط والحدائق والنقل العام",
};

/** Two applications, each at its site card, and the file that keeps the second from being read. */
interface Journey {
  readonly page: Page;
  readonly say: Say;
  readonly first: string;
  readonly second: string;
  readonly blocked: string;
}

const goTo = (page: Page, hash: string) =>
  page.evaluate((to) => {
    location.hash = to;
  }, hash);

const isAt = (page: Page, hash: string) =>
  shownWhen(page, ({ want }) => location.hash === want, { want: hash }, { timeout: STEP_MS });

async function starts(page: Page, say: Say): Promise<string> {
  await goTo(page, "#workspace/new");
  await isAt(page, "#workspace/new");
  await send(page, say, LINK);
  await siteCard(page, say, FORM);
  return shownId(page);
}

/** Makes `copy` a copy of `origin`, as a fork leaves the two, while the app runs. */
function makeCopy(userData: string, origin: string, copy: string): void {
  const db = new DatabaseSync(join(userData, "workspace", DATABASE_FILE), { timeout: STEP_MS });
  try {
    const add = db.prepare(
      "INSERT INTO forks (application_id, family, came_from, form_asked) VALUES (?, ?, ?, 1)",
    );
    add.run(Number(origin), Number(origin), null);
    add.run(Number(copy), Number(origin), Number(origin));
  } finally {
    db.close();
  }
}

/** Opens the first application, then the second, which can't be read, and finds its button. */
async function unread({ page, say, first, second, blocked }: Journey) {
  await goTo(page, `#workspace/${first}`);
  await siteCard(page, say, FORM);
  writeFileSync(blocked, "", { flag: "wx" });
  await goTo(page, `#workspace/${second}`);
  const pane = page.locator("[data-part=agent]");
  const retry = pane.getByRole("button", { name: say("workspace.reload") });
  await shown(retry, { timeout: STEP_MS });
  await drawn(page);
  const area = await retry.boundingBox();
  assert.ok(area);
  const press = () => page.mouse.click(area.x + area.width / 2, area.y + area.height / 2);
  return { retry, area, press };
}

type Area = Awaited<ReturnType<typeof unread>>["area"];

/** The middle of what `link` and the button's place share, where a second click can land. */
async function sharedSpot(link: Locator, area: Area) {
  await shown(link, { timeout: STEP_MS });
  const box = await link.boundingBox();
  assert.ok(box);
  const left = Math.max(box.x, area.x);
  const right = Math.min(box.x + box.width, area.x + area.width);
  const top = Math.max(box.y, area.y);
  const bottom = Math.min(box.y + box.height, area.y + area.height);
  assert.ok(right - left > 4 && bottom - top > 4, "the link is not where the button stood");
  return [(left + right) / 2, (top + bottom) / 2] as const;
}

/** Waits until the page is where `link` goes, as `follow` presses it. */
async function follows(page: Page, link: Locator, follow: () => Promise<void>) {
  const goes = await link.getAttribute("href");
  assert.ok(goes);
  await follow();
  await isAt(page, goes);
}

/** A failed try leaves the button at work, and the click after a good one follows no link. */
async function keepsFromLink(journey: Journey, link: Locator, picture: string) {
  const { page, blocked } = journey;
  const { retry, area, press } = await unread(journey);
  await attachmentShot(page, join(shots, `${picture}-failed.png`));
  const failed = page.waitForEvent("pageerror", { timeout: STEP_MS });
  await press();
  await failed;
  await shown(retry.and(page.locator('[aria-busy="false"]')));
  unlinkSync(blocked);
  await press();
  const spot = await sharedSpot(link, area);
  await attachmentShot(page, join(shots, `${picture}.png`));
  const here = page.url();
  await page.mouse.click(...spot);
  await drawn(page);
  assert.equal(page.url(), here, "the second click followed the link");
  // Once the pointer left the place, a click there is meant.
  await page.mouse.move(area.x + area.width / 2, area.y + area.height * 3);
  await follows(page, link, () => page.mouse.click(...spot));
}

/** The place is kept from the pointer alone, and only while its application is on show. */
async function keepsNothingElse(journey: Journey, link: Locator) {
  const { page, say, first, blocked } = journey;
  const byKey = await unread(journey);
  unlinkSync(blocked);
  await byKey.press();
  await shown(link, { timeout: STEP_MS });
  await follows(page, link, () => link.press("Enter"));
  const other = await unread(journey);
  unlinkSync(blocked);
  await other.press();
  await shown(link, { timeout: STEP_MS });
  await goTo(page, `#workspace/${first}`);
  await siteCard(page, say, FORM);
  const spot = await sharedSpot(link, other.area);
  await follows(page, link, () => page.mouse.click(...spot));
}

for (const language of ["en", "ar"] as const)
  for (const textSize of ["standard", "larger"] as const)
    void test(
      `a second click on Reload application follows no link in ${language}, in ${textSize} text`,
      LIMIT,
      async () => {
        const name = `reload-second-click-${language}-${textSize}`;
        const userData = freshFolder(name);
        const turns = [{ calls: firstTurnCalls(FORM) }, { calls: firstTurnCalls(FORM) }];
        writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
        const app = await startApp(userData, { language, appearance: "light", textSize });
        const { page } = app;
        const say = messagesOf(language);
        try {
          await setPageSize(page, { width: 960, height: 640 });
          const first = await starts(page, say);
          const second = await starts(page, say);
          const pictures = join(userData, "workspace", "attachments");
          mkdirSync(pictures, { recursive: true });
          const journey = { page, say, first, second, blocked: join(pictures, second) };
          const search = await page.evaluate(
            (called) => window.applycalm.addSearch(called),
            SEARCH[language],
          );
          const put = (application: string, into: typeof search | null) =>
            page.evaluate((move) => window.applycalm.putInSearch(move), {
              application,
              search: into,
            });
          await put(first, search);
          await put(second, search);
          const folder = page.locator("[data-part=search-crumb] a");
          await keepsFromLink(journey, folder, `${name}-search`);
          await keepsNothingElse(journey, folder);
          await put(second, null);
          makeCopy(userData, first, second);
          const origin = page.locator("[data-part=fork-crumb] a");
          await keepsFromLink(journey, origin, `${name}-copy`);
        } finally {
          await app.close();
        }
      },
    );

void test("the app never came to the front while the tests ran", neverInFront);
