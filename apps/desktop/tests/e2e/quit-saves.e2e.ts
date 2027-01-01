// A quit right after the person approved a CV (Next 94). The app prints and saves the CV before it
// exits, and starts no turn after it.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts quit-saves
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { runsOf } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { read, SUMMARY, turnsIn } from "./fill-steps.ts";
import { appWith, importCvs, toFitCard } from "./fit-steps.ts";
import { shownId } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const FORM = forms.pageUrl("greenhouse");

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
    // The page approves and closes its window in one task, so on a slow Mac too the quit comes
    // before the CV is saved.
    await approve.evaluate((button: HTMLElement) => {
      setTimeout(() => {
        button.click();
        window.close();
      }, 0);
    });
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

void test("the app stayed in the background", neverInFront);
