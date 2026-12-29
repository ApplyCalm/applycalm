// The page of a filled form that the browser holds no more, as after the app closed (Next 888): when
// it counts as gone, and what the person's press may open.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Resolve } from "@applycalm/browser-engine/guard/public";
import { addApplication, statusOf } from "@applycalm/core/applications";
import { noteClosedPages } from "@applycalm/core/closed-pages";
import { handOff } from "@applycalm/core/fill";
import {
  answerSite,
  askSite,
  endRun,
  listConfirmedSites,
  proposeRoute,
  revokeConfirmedSite,
  runsOf,
  startRun,
  waitingAsk,
} from "@applycalm/core/runs";
import { askSiteAgain } from "@applycalm/core/site-again";
import { moveApplication } from "@applycalm/core/tracking";
import type { FeedEvent } from "../../src/shared/job.ts";
import {
  formGone,
  formOpen,
  formShown,
  needsShown,
  type FormTab,
  openForm,
  sameForm,
} from "../../src/main/form-page.ts";
import { storedJob } from "../../src/main/stored-job.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { withPhones } from "./phone-desk.ts";

// Made-up data only (AGENTS.md, rule 8).
const HOST = "jobs.orchard.example";
const FORM = `https://${HOST}/garden-planner/apply?from=board`;
const onWeb = async () => ["93.184.216.34"];
const atHome = async () => ["192.168.1.1"];
const at = "2026-12-27T08:00:00.000Z";

/** An application whose form is on the site the person confirmed, or that still asks about it. */
async function onForm(workspace: Workspace) {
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
  const confirm = async () => {
    const asked = (await workspace(waitingAsk(application)))?.ask.at ?? "";
    await workspace(answerSite(application, { domain: HOST, asked, confirmed: true }));
  };
  return { application, run, confirm };
}

/** The steps the button takes in the browser, with what they did. */
function steps(resolve: Resolve = onWeb) {
  const moved: string[] = [];
  const now = { stands: true, shows: false, loads: true };
  return {
    moved,
    now,
    with: {
      resolve,
      stands: () => now.stands,
      shows: () => now.shows,
      moves: async (address: URL) => {
        moved.push(address.href);
        return now.loads;
      },
    },
  };
}

void test("the form opens again on the confirmed site alone, and on the public web alone", () =>
  withPhones(async ({ workspace }) => {
    const { application, confirm } = await onForm(workspace);
    const early = steps();
    assert.equal(await openForm(workspace, application, early.with), "notConfirmed");
    await confirm();
    const home = steps(atHome);
    assert.equal(await openForm(workspace, application, home.with), "failed");
    assert.deepEqual([...early.moved, ...home.moved], []);
    const web = steps();
    assert.equal(await openForm(workspace, application, web.with), "done");
    assert.deepEqual(web.moved, [FORM]);
    // The page that is open already is shown and not loaded over what the person typed.
    web.now.shows = true;
    assert.equal(await openForm(workspace, application, web.with), "done");
    assert.deepEqual(web.moved, [FORM]);
  }));

void test("a page that does not load says so, and one opened during the lookup is not loaded over", () =>
  withPhones(async ({ workspace }) => {
    const { application, confirm } = await onForm(workspace);
    await confirm();
    const offline = steps();
    offline.now.loads = false;
    assert.equal(await openForm(workspace, application, offline.with), "failed");
    const slow = steps(async () => {
      slow.now.shows = true;
      return onWeb();
    });
    assert.equal(await openForm(workspace, application, slow.with), "done");
    assert.deepEqual(slow.moved, []);
  }));

const TAB: FormTab = { address: "", failed: false, held: false, used: false };

void test("a page on the confirmed site that a fill or the person used is the form's, on any path", () => {
  const sites = [FORM];
  const step = `https://${HOST}/session/42/step-2`;
  assert.equal(formOpen(FORM, sites, { ...TAB, address: FORM }), true);
  assert.equal(formOpen(FORM, sites, { ...TAB, address: step }), false, "nobody was there");
  for (const by of [{ used: true }, { held: true }]) {
    assert.equal(formOpen(FORM, sites, { ...TAB, address: step, ...by }), true);
    assert.equal(formOpen(FORM, sites, { ...TAB, address: "about:blank", ...by }), false);
    const failed = { ...TAB, address: FORM, failed: true, ...by };
    assert.equal(formOpen(FORM, sites, failed), false, "the page did not load");
  }
  // Opened by its button, it may have led to another site, as to a sign-in.
  const led = { ...TAB, address: "https://login.example/apply", opened: FORM };
  assert.equal(formOpen(FORM, sites, led), true);
  assert.equal(formOpen(FORM, sites, { ...led, opened: `https://${HOST}/other` }), false);
});

void test("the card is told that the site was taken back, and nothing of a page there", () =>
  withPhones(async ({ workspace }) => {
    const { application, run, confirm } = await onForm(workspace);
    await confirm();
    await workspace(handOff(run, { reason: "ready_to_submit", message: "Read it." }));
    const runs = await workspace(runsOf(application));
    const tab = { ...TAB, address: FORM };
    const shown = () => formShown(workspace, application, runs, tab);
    assert.deepEqual(await shown(), { formGone: true, formOpen: true });
    for (const { id } of await workspace(listConfirmedSites))
      await workspace(revokeConfirmedSite(id));
    assert.deepEqual(await shown(), { formGone: true, siteTaken: true });
    const held = { ...tab, held: true };
    assert.deepEqual(await formShown(workspace, application, runs, held), { siteTaken: true });
  }));

void test("a ready form whose page was lost while the app ran asks to be filled again too", () =>
  withPhones(async ({ workspace }) => {
    const { application, run, confirm } = await onForm(workspace);
    await confirm();
    await workspace(handOff(run, { reason: "ready_to_submit", message: "Read it." }));
    await workspace(endRun(run, "ended"));
    const stored = await workspace(storedJob(application));
    assert.equal(stored.needs, undefined);
    assert.deepEqual(needsShown(stored, {}), {});
    assert.deepEqual(needsShown(stored, { formGone: true }), { needs: "refill" });
    const taken = { formGone: true, siteTaken: true } as const;
    assert.deepEqual(needsShown(stored, taken), { needs: "siteAgain" });
    // Once the app closed, core says it, and a status the person chose since then stands.
    await workspace(noteClosedPages);
    assert.equal((await workspace(storedJob(application))).needs, "refill");
    await workspace(moveApplication(application, "in_progress"));
    const chosen = await workspace(storedJob(application));
    assert.deepEqual(needsShown(chosen, { formGone: true }), {});
  }));

void test("a slow address moves no tab once the agent has the application", () =>
  withPhones(async ({ workspace }) => {
    const { application, confirm } = await onForm(workspace);
    await confirm();
    const slow = steps(async () => {
      slow.now.stands = false;
      return onWeb();
    });
    assert.equal(await openForm(workspace, application, slow.with), "done");
    assert.deepEqual(slow.moved, []);
  }));

void test("a yes taken back while the address is looked up opens nothing", () =>
  withPhones(async ({ workspace }) => {
    const { application, confirm } = await onForm(workspace);
    await confirm();
    const slow = steps(async () => {
      for (const { id } of await workspace(listConfirmedSites))
        await workspace(revokeConfirmedSite(id));
      return onWeb();
    });
    assert.equal(await openForm(workspace, application, slow.with), "notConfirmed");
    assert.deepEqual(slow.moved, []);
  }));

/** The person confirms another site for the form of `application`, which stands from then on. */
async function toQuarry(workspace: Workspace, application: number, run: number) {
  const domain = "apply.quarry.example";
  const url = `https://${domain}/garden-planner`;
  const evidence = "The form's own page.";
  await workspace(proposeRoute(run, { kind: "employer_site", url, evidence }));
  await workspace(askSite(run, domain));
  const asked = (await workspace(waitingAsk(application)))?.ask.at ?? "";
  await workspace(answerSite(application, { domain, asked, confirmed: true }));
}

void test("a form on another site by the time the lookup answers is not opened by the press", () =>
  withPhones(async ({ workspace }) => {
    const { application, run, confirm } = await onForm(workspace);
    await confirm();
    const slow = steps(async () => {
      await toQuarry(workspace, application, run);
      return onWeb();
    });
    assert.equal(await openForm(workspace, application, slow.with), "done");
    assert.deepEqual(slow.moved, []);
  }));

void test("a yes taken back while an older site still has its own says so", () =>
  withPhones(async ({ workspace }) => {
    const { application, run, confirm } = await onForm(workspace);
    await confirm();
    await toQuarry(workspace, application, run);
    const slow = steps(async () => {
      for (const { id, domain } of await workspace(listConfirmedSites))
        if (domain === "apply.quarry.example") await workspace(revokeConfirmedSite(id));
      return onWeb();
    });
    assert.equal(await openForm(workspace, application, slow.with), "notConfirmed");
    assert.deepEqual(slow.moved, []);
  }));

void test("a site taken back in Settings is asked about again, and the yes leaves the form as it was", () =>
  withPhones(async ({ workspace }) => {
    const { application, run, confirm } = await onForm(workspace);
    await confirm();
    await workspace(handOff(run, { reason: "ready_to_submit", message: "Read it." }));
    await workspace(endRun(run, "ended"));
    assert.equal(await workspace(askSiteAgain(application)), "confirmed", "the yes stands");
    for (const { id } of await workspace(listConfirmedSites))
      await workspace(revokeConfirmedSite(id));
    assert.equal(await openForm(workspace, application, steps().with), "notConfirmed");
    assert.equal(await workspace(askSiteAgain(application)), "asked");
    assert.equal(await workspace(askSiteAgain(application)), "notNow", "the card waits already");
    assert.equal(await workspace(statusOf(application)), "needs_you");
    assert.equal((await workspace(waitingAsk(application)))?.ask.address, FORM);
    await confirm();
    assert.equal(await workspace(statusOf(application)), "ready");
    assert.equal(await openForm(workspace, application, steps().with), "done");
  }));

void test("another posting of the same employer is not the form's page", () => {
  const form = `https://${HOST}/garden-planner/apply?job=7`;
  for (const same of [form, `${form}#top`, `https://${HOST}/garden-planner/apply/step-2?job=7&x=1`])
    assert.equal(sameForm(form, same), true, same);
  for (const other of [
    `https://${HOST}/head-gardener/apply?job=7`,
    `https://${HOST}/garden-planner/apply?job=8`,
    `https://${HOST}/garden-planner/apply-now?job=7`,
    `https://elsewhere.example/garden-planner/apply?job=7`,
    "",
  ])
    assert.equal(sameForm(form, other), false, other);
  // Some sites keep the posting after the #.
  const board = `https://${HOST}/careers#/job/7`;
  for (const same of [board, `${board}/`, `${board}/apply`])
    assert.equal(sameForm(board, same), true, same);
  for (const other of [`https://${HOST}/careers#/job/8`, `https://${HOST}/careers`, `${board}8`])
    assert.equal(sameForm(board, other), false, other);
  assert.equal(sameForm(`https://${HOST}/careers`, `https://${HOST}/careers#!/job/8`), false);
});

void test("a form whose address names one part twice is the same form", () => {
  const form = `https://${HOST}/garden-planner/apply?tag=a&tag=b`;
  for (const same of [form, `${form}&step=2`]) assert.equal(sameForm(form, same), true, same);
  for (const other of ["tag=a", "tag=a&tag=c", "tag=b&tag=a", "tag=a%20b", "tag=a&tag=b&tag=c"])
    assert.equal(sameForm(form, `https://${HOST}/garden-planner/apply?${other}`), false, other);
});

void test("a form once noted as gone stays gone in a tab the agent fills, until a new one is handed over", () => {
  const ready: FeedEvent = { kind: "handoff", reason: "ready_to_submit", message: "Read it.", at };
  const noted: FeedEvent = { kind: "formGone", at };
  assert.equal(formGone([{ events: [ready] }], true), false);
  assert.equal(formGone([{ events: [ready] }], false), true);
  assert.equal(formGone([{ events: [ready, noted] }, { events: [] }], true), true);
  assert.equal(formGone([{ events: [ready, noted] }, { events: [ready] }], true), false);
  const closed: FeedEvent = { kind: "pageClosed", at };
  assert.equal(formGone([{ events: [ready, closed] }], true), true);
  // On a site they said is not the one, the card is a record of what was filled in.
  const site: FeedEvent = { kind: "site", address: FORM, domain: HOST, at };
  const refused: FeedEvent = { kind: "siteAnswer", confirmed: false, at };
  assert.equal(formGone([{ events: [ready, site, refused] }], false), false);
});
