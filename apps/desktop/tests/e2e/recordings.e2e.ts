// Recordings of an application's tab as a person uses them (T3_FEATURES §7): none until they turn
// them on in Settings, and then the agent's work played back in the application's record, with the
// keys, and deleted there. In English and Arabic, against the local form server.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts recordings
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, openSettings, type RunningApp, shown, STEP_MS, watchFront } from "./app.ts";
import { approveCv, read, SUMMARY, turnsIn, type } from "./fill-steps.ts";
import { appWith, fitCard, importCvs } from "./fit-steps.ts";
import { JOB, send, shownId, siteCard, stopNote } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/pictures/tab-recordings");
mkdirSync(shots, { recursive: true });

const FORM = forms.pageUrl("greenhouse");
/** Types two answers and is still at work after, so the person ends the turn. */
const FILL = {
  calls: [read, type("First name *", "Rana"), read, type("Last name *", "Example"), read],
  waits: true,
};

interface Run {
  readonly app: RunningApp & { readonly userData: string };
  readonly say: Say;
  readonly shot: (part: string) => Promise<unknown>;
}

/** The pictures kept of application `id`, by their files' names, the oldest first. */
function keptOf({ app }: Run, id: string): string[] {
  const folder = join(app.userData, "workspace", "attachments", id);
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((name) => name.startsWith("recording-"))
    .toSorted();
}

/** Waits until `enough` pictures of application `id` are kept, or says how many there were. */
async function untilKept(run: Run, id: string, enough: number): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  const look = async (): Promise<void> => {
    const { length } = keptOf(run, id);
    if (length >= enough) return;
    assert.ok(Date.now() < deadline, `only ${length} pictures were kept`);
    // The page answers between two looks, so the test takes no time from the app at work.
    await run.app.page.evaluate(() => new Promise(requestAnimationFrame));
    await look();
  };
  await look();
}

/** Goes from the site's card to the fill turn, and stops the agent once it was recorded there. */
async function fills(run: Run, id: string): Promise<void> {
  const { app, say } = run;
  const { page } = app;
  await page.goto(`applycalm://app/index.html#workspace/${id}`);
  const site = await siteCard(page, say, FORM);
  await site.getByRole("button", { name: say("site.confirm") }).click();
  const fit = await fitCard(page, say);
  await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
  await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
  await approveCv(page, say);
  await untilKept(run, id, 3);
  await page.getByRole("button", { name: say("composer.stop"), exact: true }).click();
  await shown(stopNote(page, say).last(), { timeout: STEP_MS });
}

async function turnsOn({ app, say, shot }: Run): Promise<void> {
  const { page } = app;
  await openSettings(page, "browser");
  const row = page.getByRole("radiogroup", { name: say("settings.recordTab.label") });
  await shown(row.getByRole("radio", { name: say("settings.recordTab.off"), checked: true }));
  await shown(page.getByText(say("settings.recordTab.description")));
  await row.getByRole("radio", { name: say("settings.recordTab.on") }).click();
  await shown(row.getByRole("radio", { name: say("settings.recordTab.on"), checked: true }));
  await shot("settings");
}

const recordOf = async (page: Page, id: string) => {
  await page.goto(`applycalm://app/index.html#applications/${id}`);
  const record = page.locator("[data-part=record]");
  await shown(record.getByRole("heading", { name: JOB.role }), { timeout: STEP_MS });
  return record;
};

/** The place the player says it is at, such as "Picture 2 of 5". */
const place = (say: Say, at: number, of: number) =>
  say("recording.place").replace("{{at}}", String(at)).replace("{{of}}", String(of));

/** Plays the recording of `id`, moves along it with the keys, and deletes it. */
async function playsBack({ app, say, shot, ...run }: Run & { readonly rtl: boolean }, id: string) {
  const { page } = app;
  const record = await recordOf(page, id);
  const all = keptOf({ app, say, shot }, id).length;
  const button = (key: "play" | "previous" | "next" | "delete") =>
    record.getByRole("button", { name: say(`recording.${key}`), exact: true });
  const at = (place_: number) => record.getByText(place(say, place_, all), { exact: true });
  await button("play").scrollIntoViewIfNeeded();
  await shown(at(1));
  await button("play").click();
  // It plays to the end by itself, and stops there.
  await shown(at(all), { timeout: STEP_MS });
  await shown(button("play"));
  // The tab is taller than the frame is, and all of its picture is seen.
  const picture = record.getByRole("img", { name: say("recording.picture").split("{{")[0] ?? "" });
  await shown(picture);
  const inner = await picture.boundingBox();
  const frame = await picture.locator("..").boundingBox();
  assert.ok(inner !== null && frame !== null);
  assert.ok(inner.height <= frame.height, `${inner.height} px are cut to ${frame.height}`);
  await shot("record");
  const line = record.getByRole("slider", { name: say("recording.slider") });
  await line.press("Home");
  await shown(at(1));
  await line.press(run.rtl ? "ArrowLeft" : "ArrowRight");
  await shown(at(2));
  await line.press(run.rtl ? "ArrowRight" : "ArrowLeft");
  await shown(at(1));
  await button("next").click();
  await shown(at(2));
  await button("previous").click();
  await shown(at(1));
  await line.press("End");
  await shown(at(all));

  await button("delete").click();
  const asks = page.getByRole("alertdialog");
  await shown(asks.getByText(say("recording.deleteWhat")));
  await shot("delete");
  await asks.getByRole("button", { name: say("commands.delete"), exact: true }).click();
  await shown(record.getByRole("heading", { name: say("recording.title") }), {
    state: "detached",
  });
  assert.deepEqual(keptOf({ app, say, shot }, id), []);
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  void test(
    `recordings start off, play back in the record and are deleted (${language})`,
    LIMIT,
    async () => {
      const turns = turnsIn(language, FORM, [FILL]);
      const app = await appWith(`recordings-${language}`, language, turns, appearance);
      const shot = (part: string) =>
        app.page.screenshot({ path: join(shots, `${part}-${language}-${appearance}.png`) });
      const run = { app, say: messagesOf(language), shot, rtl: language === "ar" };
      try {
        await importCvs(app.page);
        await send(app.page, run.say, FORM);
        await siteCard(app.page, run.say, FORM);
        const id = shownId(app.page);
        assert.deepEqual(keptOf(run, id), [], "nothing is kept before the person turns it on");
        await turnsOn(run);
        await fills(run, id);
        if (process.platform !== "win32")
          for (const name of keptOf(run, id)) {
            const file = join(app.userData, "workspace", "attachments", id, name);
            assert.equal(statSync(file).mode & 0o777, 0o600);
          }
        await playsBack(run, id);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
