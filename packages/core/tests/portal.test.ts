// A government job portal (PRD, Journey C1): the person fills it by hand, with a pack, and can
// change that later (owner, 2026-12-25). It is known by the signs the agent saw there.
import assert from "node:assert/strict";
import { test } from "node:test";
import { listApplications } from "../src/applications.ts";
import { handOff, waitsForHandBack } from "../src/fill.ts";
import { dueTurn } from "../src/fit.ts";
import {
  askSiteSeen,
  changePortalAnswer,
  handOffPortal,
  isPortal,
  type PortalSign,
} from "../src/portal.ts";
import {
  AskChanged,
  confirmedHosts,
  confirmedSite,
  employerRoute,
  endRun,
  proposeRoute,
  runsOf,
  startRun,
} from "../src/runs.ts";
import { moveApplication } from "../src/tracking.ts";
import {
  approved,
  atTime,
  failure,
  HOST,
  inStore,
  iso,
  lastEvents,
  MINUTE,
  NOW,
  ON_SITE,
  status,
} from "./filling.ts";
import { recorded } from "./fit-job.ts";
import { inFolder } from "./folder.ts";
import { answerCard } from "./site-card.ts";

// Made-up data only (AGENTS.md, rule 8).
const PORTAL = "vacancies.gov.qz";
const POSTING = `https://${PORTAL}/jobs/4821`;
const ON_PORTAL = { kind: "employer_site" as const, url: POSTING, evidence: "It lists the job." };
const SIGN_IN = "Sign in with your national account, then hand the tab back.";
const LATER = NOW + MINUTE;

void test("a sign-in with a national identity, or a national number to get in, is a portal on any host", () => {
  for (const host of ["jobs.harbor.example", PORTAL]) {
    assert.equal(isPortal(["national_sign_in"], host), true, host);
    assert.equal(isPortal(["national_number"], host), true, host);
  }
});

void test("a state's job portal is one by its own words only on a government's host", () => {
  const governments = ["gov.qz", "jobs.gov.qz", "empleo.gob.qz", "emploi.gouv.qz", "a.go.qz"];
  for (const host of [...governments, "jobs.govt.qz", "a.gub.qz", "a.gv.qz", "jobs.example.gov"])
    assert.equal(isPortal(["state_portal"], host), true, host);
  const others = ["jobs.harbor.example", "gov.example.com", "go.example.com", "mygov.qz", "gov"];
  for (const host of others) assert.equal(isPortal(["state_portal"], host), false, host);
});

void test("a government's host with none of the signs is no portal", () => {
  assert.equal(isPortal([], PORTAL), false);
});

/** An application whose job is on the portal's page, asked about with `signs`. */
const asked = async (folder: string, signs: readonly PortalSign[]) => {
  const { application, runId } = await recorded(folder, false);
  await atTime(folder, NOW, proposeRoute(runId, ON_PORTAL));
  await atTime(folder, NOW, askSiteSeen(runId, PORTAL, signs));
  return { application, runId };
};

const routeOf = async (folder: string) =>
  (await inStore(folder, listApplications)).map(({ route }) => route);
const answered = (application: number, confirmed: boolean, domain = PORTAL) =>
  answerCard(application, { domain, confirmed });

void test("the portal's card says it is one, and until the person answers nothing goes on", () =>
  inFolder(async (folder) => {
    const { application } = await asked(folder, ["national_sign_in"]);
    const card = { kind: "site", address: POSTING, domain: PORTAL, board: true, portal: true };
    assert.deepEqual(await lastEvents(folder, application, 1), [{ ...card, at: iso(NOW) }]);
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "none");
  }));

void test("a public employer's own form on a government's host is asked about and filled as any other", () =>
  inFolder(async (folder) => {
    const { application } = await asked(folder, []);
    const card = { kind: "site", address: POSTING, domain: PORTAL, at: iso(NOW) };
    assert.deepEqual(await lastEvents(folder, application, 1), [card]);
    await atTime(folder, LATER, answered(application, true));
    assert.deepEqual(await routeOf(folder), ["employer_site"]);
    assert.equal((await inStore(folder, employerRoute(application))).address, POSTING);
  }));

void test("by hand leaves the portal to the person, with the CV and then the pack to prepare", () =>
  inFolder(async (folder) => {
    const { application } = await asked(folder, ["national_number"]);
    await atTime(folder, LATER, answered(application, false));
    assert.deepEqual(await routeOf(folder), ["board_only"]);
    assert.deepEqual(await inStore(folder, confirmedHosts(application)), []);
    assert.equal(await inStore(folder, dueTurn(application)), "fit");
  }));

void test("a yes lets the agent fill the portal as a site that is not the employer's own", () =>
  inFolder(async (folder) => {
    const { application } = await asked(folder, ["national_sign_in"]);
    await atTime(folder, LATER, answered(application, true));
    assert.deepEqual(await routeOf(folder), ["board_form"]);
    const site = await inStore(folder, confirmedSite(application));
    assert.deepEqual(site, { form: POSTING, sites: [POSTING] });
    assert.equal(await inStore(folder, dueTurn(application)), "fit");
    // The person's own Codex setup runs on an employer's own site alone.
    assert.deepEqual((await inStore(folder, employerRoute(application))).sites, []);
  }));

/** A fill whose agent met the portal's sign-in on the form's page, and gave the tab back. */
async function met(folder: string) {
  const application = await approved(folder);
  const run = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(folder, LATER, handOffPortal(run, SIGN_IN));
  await atTime(folder, LATER, endRun(run, "ended"));
  return application;
}

void test("a portal's sign-in met while filling gives the person the tab, and asks how to go on", () =>
  inFolder(async (folder) => {
    const application = await met(folder);
    const at = iso(LATER);
    assert.deepEqual(await lastEvents(folder, application, 2), [
      { kind: "handoff", reason: "login_required", message: SIGN_IN, at },
      { kind: "site", address: ON_SITE.url, domain: HOST, board: true, portal: true, at },
    ]);
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "none");
  }));

void test("by hand after that sign-in goes on to the pack, and no Hand back waits", () =>
  inFolder(async (folder) => {
    const application = await met(folder);
    assert.equal(await inStore(folder, waitsForHandBack(application)), true);
    await atTime(folder, LATER, answered(application, false, HOST));
    assert.equal(await inStore(folder, dueTurn(application)), "pack");
    assert.equal(await inStore(folder, waitsForHandBack(application)), false);
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
  }));

void test("a yes after that sign-in waits for the person's Hand back, and the portal is not asked about again", () =>
  inFolder(async (folder) => {
    const application = await met(folder);
    await atTime(folder, LATER, answered(application, true, HOST));
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
    const again = await atTime(folder, LATER, startRun(application, "codex"));
    await atTime(folder, LATER, handOffPortal(again, SIGN_IN));
    const at = iso(LATER);
    const handoff = { kind: "handoff", reason: "login_required", message: SIGN_IN, at };
    assert.deepEqual(await lastEvents(folder, application, 2), [handoff]);
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
  }));

/** The card of `application` that the feed shows last, as its button names it. */
const shownCard = async (folder: string, application: number) => {
  const events = (await inStore(folder, runsOf(application))).flatMap((run) => run.events);
  const card = events.findLast((event) => event.kind === "site");
  return { domain: card?.domain ?? "", asked: card?.at ?? "" };
};

void test("the person can change it both ways, and the turn that is due follows", () =>
  inFolder(async (folder) => {
    const application = await met(folder);
    await atTime(folder, LATER, answered(application, false, HOST));
    const change = async (confirmed: boolean, at: number) => {
      const card = await shownCard(folder, application);
      await atTime(folder, at, changePortalAnswer(application, { ...card, confirmed }));
    };
    await change(true, LATER + MINUTE);
    assert.deepEqual(await routeOf(folder), ["board_form"]);
    assert.deepEqual(await inStore(folder, confirmedHosts(application)), [HOST]);
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
    await change(false, LATER + 2 * MINUTE);
    assert.deepEqual(await routeOf(folder), ["board_only"]);
    assert.deepEqual(await inStore(folder, confirmedHosts(application)), []);
    assert.equal(await inStore(folder, dueTurn(application)), "pack");
  }));

void test("a change before the CV is chosen leads to the same CV proposal", () =>
  inFolder(async (folder) => {
    const { application, runId } = await asked(folder, ["national_sign_in"]);
    await atTime(folder, LATER, answered(application, false));
    await atTime(folder, LATER, endRun(runId, "ended"));
    const card = await shownCard(folder, application);
    await atTime(folder, LATER, changePortalAnswer(application, { ...card, confirmed: true }));
    assert.deepEqual(await routeOf(folder), ["board_form"]);
    assert.equal(await inStore(folder, dueTurn(application)), "fit");
  }));

void test("a change is refused where the card is another, unanswered, no portal's, or its turn works", () =>
  inFolder(async (folder) => {
    const refused = async (application: number, given: object) => {
      const shown = { ...(await shownCard(folder, application)), confirmed: true, ...given };
      const error = await failure(folder, changePortalAnswer(application, shown));
      assert.ok(error instanceof AskChanged, JSON.stringify(given));
    };
    const { application, runId } = await asked(folder, ["national_sign_in"]);
    await refused(application, {});
    await atTime(folder, LATER, answered(application, false));
    // The run that asked is still ending.
    await refused(application, {});
    await atTime(folder, LATER, endRun(runId, "ended"));
    await refused(application, { confirmed: false });
    await refused(application, { domain: "other.example" });
    await refused(application, { asked: iso(LATER) });
    await atTime(folder, LATER, moveApplication(application, "archived"));
    await refused(application, {});
    const ordinary = await approved(folder);
    await refused(ordinary, { confirmed: false });
  }));

void test("any other handoff asks nothing about a portal", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, handOff(run, { reason: "login_required", message: SIGN_IN }));
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
  }));
