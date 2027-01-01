// A quit right after the person approved a CV (Next 94). The app prints and saves the CV before it
// exits, and starts no turn after it. And one right after they said yes to a job the agent suggests
// (Next 1339), which the app adds before it exits.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts quit-saves
import assert from "node:assert/strict";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { listApplications } from "@applycalm/core/applications";
import { runsOf } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Locator } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { asking, on } from "./approval-steps.ts";
import { read, SUMMARY, turnsIn } from "./fill-steps.ts";
import { appWith, FIT_TURN, importCvs, importTurn, toFitCard } from "./fit-steps.ts";
import { firstTurnCalls, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const FORM = forms.pageUrl("greenhouse");

/**
 * Presses `button` and closes the window in one task of the page, so on a slow Mac too the quit
 * comes before what the press asked for is kept.
 */
const pressAndClose = (button: Locator) =>
  button.evaluate((one: HTMLElement) => {
    setTimeout(() => {
      one.click();
      window.close();
    }, 0);
  });

void test("a quit right after Approve CV saves the CV first", LIMIT, async () => {
  const say = messagesOf("en");
  const app = await appWith("quit-saves", "en", turnsIn("en", FORM, [{ calls: [read] }]));
  let id = 0;
  try {
    const { page } = app;
    await importCvs(page);
    const fit = await toFitCard(page, say, { link: FORM, form: FORM });
    await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
    await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
    id = Number(shownId(page));
    const feed = page.locator("[data-part=feed]");
    const approve = feed.getByRole("button", { name: say("workspace.approveCv") });
    await shown(approve);
    await pressAndClose(approve);
    await app.quits();
  } finally {
    await app.close();
  }
  const workspace = join(app.userData, "workspace");
  const runs = await Effect.runPromise(Effect.provide(runsOf(id), storageLayer(workspace)));
  const kinds = runs.flatMap((run) => run.events).map((event) => event.kind);
  assert.equal(kinds.includes("tailorApproved"), true, kinds.join(" "));
  const folders = readdirSync(join(workspace, "applications"));
  assert.equal(folders.length, 1);
  const saved = join(workspace, "applications", String(folders[0]), "resume.pdf");
  // A PDF that was cut short has its start and not its end mark.
  assert.match(readFileSync(saved, "latin1"), /^%PDF-[^]*%%EOF\s*$/u);
  // The fill turn the approval leads to is the next start's.
  assert.equal(runs.length, 3);
});

void test(
  "a quit right after a yes to a job the agent suggests adds the job first",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    // Made-up data only (AGENTS.md, rule 8).
    const job = { company: "Tern Instruments", role: "Interface Designer" };
    const suggests = { name: "ac_thread_launch", arguments: job };
    const turns = [
      importTurn("en"),
      { calls: firstTurnCalls(FORM) },
      { calls: [suggests, ...FIT_TURN.calls] },
    ];
    const userData = freshFolder("quit-yes");
    writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns }));
    const settings = { language: "en", appearance: "light", looksAtOthers: true } as const;
    const app = await startApp(userData, settings);
    try {
      const { page } = app;
      await importCvs(page);
      await send(page, say, FORM);
      const site = await siteCard(page, say, FORM);
      await site.getByRole("button", { name: say("site.confirm") }).click();
      const card = await asking(page, say("approval.application"));
      const add = say("approval.addApplication");
      await on(card, add);
      await pressAndClose(card.getByRole("button", { name: add, exact: true }));
      await app.quits();
    } finally {
      await app.close();
    }
    const workspace = storageLayer(join(userData, "workspace"));
    const all = await Effect.runPromise(Effect.provide(listApplications, workspace));
    assert.ok(all.some(({ company }) => company === job.company));
  },
);

void test("the app stayed in the background", neverInFront);
