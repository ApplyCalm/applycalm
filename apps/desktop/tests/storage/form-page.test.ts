// The page of a filled form that the browser holds no more, as after the app closed (Next 888): what
// the application's page is told, and the only address the person's press may open.
import assert from "node:assert/strict";
import { test } from "node:test";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { addApplication } from "@applycalm/core/applications";
import { answerSite, askSite, proposeRoute, startRun, waitingAsk } from "@applycalm/core/runs";
import type { FeedEvent } from "../../src/shared/job.ts";
import { formAddress, formGone, isForm } from "../../src/main/form-page.ts";
import { withPhones } from "./phone-desk.ts";

// Made-up data only (AGENTS.md, rule 8).
const HOST = "jobs.orchard.example";
const FORM = `https://${HOST}/garden-planner/apply?from=board`;
const onWeb = async () => ["93.184.216.34"];
const atHome = async () => ["192.168.1.1"];
const at = "2026-12-27T08:00:00.000Z";

void test("the form opens again only on the site the person confirmed, and only on the public web", () =>
  withPhones(async ({ workspace }) => {
    const application = await workspace(
      addApplication({
        company: "Orchard Lane",
        roleTitle: "Garden planner",
        location: null,
        sourceUrl: `https://${HOST}/garden-planner`,
        status: "in_progress",
      }),
    );
    const run = await workspace(startRun(application, "codex"));
    const evidence = "The posting links here.";
    await workspace(proposeRoute(run, { kind: "employer_site", url: FORM, evidence }));
    await workspace(askSite(run, HOST));
    assert.equal(await formAddress(workspace, application, onWeb), undefined);
    const asked = (await workspace(waitingAsk(application)))?.ask.at ?? "";
    await workspace(answerSite(application, { domain: HOST, asked, confirmed: true }));
    assert.equal((await formAddress(workspace, application, onWeb))?.href, FORM);
    assert.equal(await formAddress(workspace, application, atHome), undefined);
  }));

void test("a form handed over as ready is gone once no tab holds a page its turn worked on", () => {
  const ready: FeedEvent = { kind: "handoff", reason: "ready_to_submit", message: "Read it.", at };
  const signIn: FeedEvent = { ...ready, reason: "login_required" };
  assert.deepEqual(
    formGone([{ events: [ready] }], () => false),
    { formGone: true },
  );
  assert.deepEqual(
    formGone([{ events: [ready] }], () => true),
    {},
  );
  // A page handed over for another reason waits for Hand back, which has its own words.
  assert.deepEqual(
    formGone([{ events: [ready] }, { events: [signIn] }], () => false),
    {},
  );
  assert.deepEqual(
    formGone([], () => false),
    {},
  );
});

void test("a page the person opened is no form the agent filled", () => {
  const page = { id: 9731, isDestroyed: () => false };
  try {
    assert.equal(isForm(undefined), false);
    tabOwners.bindPersons(page.id, 7);
    assert.equal(isForm(page), false);
    tabOwners.bindPrimary(page.id, 7);
    assert.equal(isForm(page), true);
    assert.equal(isForm({ ...page, isDestroyed: () => true }), false);
  } finally {
    tabOwners.forget(page.id);
  }
});
