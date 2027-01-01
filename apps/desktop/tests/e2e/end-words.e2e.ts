// A run's end names only a step the person can take now, in the words of the agent that ran it:
// no Hand back once no fill is due, no step once the application left work, Try again on a search
// OpenCode stopped once Codex is picked, a picture failure worded for the agent that ran, and a
// job link's turn the person's Send it ended says they sent the form, not that they stopped it
// (Next 338).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts end-words
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { type Case, NAMES, savedEnds } from "./end-words-steps.ts";
import { attachmentShot } from "./fit-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/e2e/end-words");
mkdirSync(shots, { recursive: true });
// Each case's job has a posting of its own, and OpenCode stopped only a company and role's search.
const postingOf = (name: string) =>
  name === "tinyfish"
    ? "Orchard Lane, Product Designer"
    : `${forms.pageUrl("employer")}?posting=end-${name}`;

/** What a case's end shows: the words it reads, words it never reads, and whether Try again. */
interface Shows {
  readonly reads: string;
  readonly never: string | undefined;
  readonly retry: boolean;
}

const shows = (reads: string, never: string | undefined, retry: boolean): Shows => ({
  reads,
  never,
  retry,
});

/** Each case's end while its application is at work. */
const atWork = (say: Say): Record<Case, Shows> => ({
  took: shows(say("run.endedWhy.tookControl"), say("run.ended.tookControl"), false),
  excluded: shows(say("run.ended.excludedCv"), say("run.endedWhy.excludedCv"), true),
  question: shows(say("run.ended.notPublicQuestion"), say("run.ended.notPublicSaved"), false),
  tinyfish: shows(say("run.ended.tinyfishKey"), undefined, true),
  pictures: shows(say("run.ended.piPictures"), say("run.ended.picturesUnsupported"), true),
  sent: shows(say("run.ended.sentForm"), say("run.ended.byPerson"), true),
});

/** The ends whose step goes once their application left work, as they read then. */
const leftWork = (say: Say): Partial<Record<Case, Shows>> => ({
  excluded: shows(say("run.endedWhy.excludedCv"), say("run.ended.excludedCv"), false),
  question: shows(say("run.ended.notPublicSaved"), say("run.ended.notPublicQuestion"), false),
  sent: shows(say("run.endedWhy.sentForm"), say("run.endedWhy.byPerson"), false),
});

/** An application to open, how its end shows, and the name of its picture. */
interface Opened {
  readonly id: string;
  readonly end: Shows;
  readonly name: string;
}

/** Opens application `id` and checks its end reads as `end` says, with a picture named `name`. */
async function endReads(page: Page, say: Say, { id, end, name }: Opened) {
  await page.evaluate((application) => {
    location.hash = `#workspace/${application}`;
  }, id);
  const feed = page.locator("[data-part=feed]");
  await shown(feed.getByText(end.reads, { exact: true }), { timeout: STEP_MS });
  if (end.never !== undefined)
    assert.equal(await feed.getByText(end.never, { exact: true }).count(), 0, name);
  // None of the cases is the person's Stop, so no run's line says they stopped it.
  const stoppedLine = say("feed.stoppedAfter", { duration: "" }).trim();
  assert.equal(await feed.getByText(stoppedLine).count(), 0, name);
  // The words that name My profile have the button that opens it.
  const profile = feed.getByRole("link", { name: say("import.openProfile") });
  const named = end.reads === say("run.ended.excludedCv") ? ["#profile"] : [];
  const leads = await profile.evaluateAll((links) =>
    links.map((link) => link.getAttribute("href")),
  );
  assert.deepEqual(leads, named, name);
  const retries = feed.getByRole("button", { name: say("run.tryAgain") });
  assert.equal(await retries.count(), end.retry ? 1 : 0, name);
  // No fill is due in any of the cases, so the browser's pane offers none either.
  const handBack = page.getByRole("button", { name: say("browser.handBack") });
  assert.equal(await handBack.count(), 0, name);
  await feed.evaluate((box) => {
    box.scrollTop = box.scrollHeight;
  });
  await attachmentShot(page, join(shots, `${name}.png`));
}

/** Moves application `id` out of work, as Mark as applied does, and reads the page afresh. */
async function leaveWork(page: Page, id: string): Promise<void> {
  await page.evaluate(
    (application) => window.applycalm.moveApplication({ application, status: "applied" }),
    id,
  );
  await page.reload();
}

void test("a run's end names only a step the person can take now, in ar", LIMIT, async () => {
  const say = messagesOf("ar");
  const { userData, idOf } = await savedEnds("ar", say, postingOf);
  const app = await startApp(userData, { language: "ar", appearance: "dark" });
  const { page } = app;
  try {
    await setPageSize(page, { width: 1280, height: 768 });
    const working = atWork(say);
    for (const name of NAMES) {
      const shot = `${name}-ar`;
      await endReads(page, say, { id: idOf(name), end: working[name], name: shot });
    }
    const left = leftWork(say);
    for (const name of NAMES) {
      const end = left[name];
      if (end === undefined) continue;
      await leaveWork(page, idOf(name));
      await endReads(page, say, { id: idOf(name), end, name: `${name}-left-ar` });
    }
  } finally {
    await app.close();
  }
});

void test("the app stayed in the background", neverInFront);
