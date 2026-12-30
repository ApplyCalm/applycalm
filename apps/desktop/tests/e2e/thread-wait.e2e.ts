// The agent of one application waits until the agent of another one stops working, in the real app
// (ARCHITECTURE §3.6). Both agents are scripted. Pictures in dist/e2e/thread-wait.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startedSites, startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { attachmentShot, FIT_TURN, fitCard, importCvs, importTurn } from "./fit-steps.ts";
import { firstTurnCalls, heard, JOB, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/thread-wait");
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8). Each name is a website of its own, and all are this computer.
const HERE = { siteHere: "*.example" };
const formOn = (name: string) =>
  forms.pageUrl("greenhouse").replace("127.0.0.1", `jobs.${name}.example`);
startedSites.push(...["kestrel", "birch"].map((name) => new URL(formOn(name)).origin));

/** The first turn on the job at `site`, whose company is `company`. */
const firstTurn = (site: string, company: string) =>
  firstTurnCalls(formOn(site)).map((call) =>
    call.name === "ac_job_record" ? { ...call, arguments: { ...JOB, company } } : call,
  );
const waitFor = (threadId: number, timeoutMs: number) => ({
  name: "ac_thread_wait",
  arguments: { threadId, timeoutMs },
});

/** Sends the job on `site` and confirms its site, so the turn that picks the CV starts. */
async function toFitTurn(page: Page, say: Say, site: string) {
  await send(page, say, formOn(site));
  const card = await siteCard(page, say, formOn(site));
  await card.getByRole("button", { name: say("site.confirm") }).click();
}

void test(
  "an agent waits while another application is at work, and hears that the person is needed there",
  LIMIT,
  async () => {
    const cue = join(freshFolder("thread-wait-cue"), "goes-on");
    const userData = freshFolder("thread-wait");
    const [list, propose] = FIT_TURN.calls;
    const turns = [
      importTurn("en"),
      { application: 1, calls: firstTurn("kestrel", "Kestrel Maps") },
      { application: 1, calls: [list, { ...propose, when: cue }] },
      { application: 2, calls: firstTurn("birch", "Birch Bakery") },
      { application: 2, calls: [waitFor(1, 1000), waitFor(1, 45_000), ...FIT_TURN.calls] },
    ];
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(
      userData,
      { language: "en", appearance: "light", looksAtOthers: true },
      HERE,
    );
    const { page } = app;
    const say = messagesOf("en");
    const feed = page.locator("[data-part=feed]");
    const answers = () => heard(userData, "ac_thread_wait").map((reply) => JSON.stringify(reply));
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      await importCvs(page);
      await toFitTurn(page, say, "kestrel");
      const kestrel = shownId(page);
      await page
        .getByRole("navigation", { name: say("frame.workingOn") })
        .getByRole("button", { name: say("start.newApplication"), exact: true })
        .click();
      await shown(page.getByRole("heading", { name: say("start.newApplication"), exact: true }));
      await toFitTurn(page, say, "birch");
      assert.notEqual(shownId(page), kestrel);

      const [first] = await until("the first wait to end", async () => {
        const told = answers();
        return told.length === 0 ? undefined : told;
      });
      assert.match(first ?? "", /working.*timedOut\\*":true/);
      await shown(feed.getByText(say("feed.looked"), { exact: true }), { timeout: STEP_MS });
      await shown(feed.getByText("Kestrel Maps").first());
      await attachmentShot(page, join(shots, "waits.png"));
      assert.equal(answers().length, 1, "the second wait ended while the other agent worked");

      writeFileSync(cue, "");
      await fitCard(page, say);
      const [, second] = answers();
      assert.match(second ?? "", /needsPerson.*timedOut\\*":false/);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
