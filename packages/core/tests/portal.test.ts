// A government job portal (PRD, Journey C1): the person fills it by hand, with a pack (owner,
// 2026-12-25). It is known by the signs the agent saw there, and the person can say it is none.
import assert from "node:assert/strict";
import { test } from "node:test";
import { listApplications } from "../src/applications.ts";
import { endTurn } from "../src/approvals.ts";
import { attentionOf } from "../src/attention.ts";
import { handOff, waitsForHandBack } from "../src/fill.ts";
import { dueTurn } from "../src/fit.ts";
import { preparePack } from "../src/pack.ts";
import {
  askSiteSeen,
  handOffPortal,
  isPortal,
  keepSiteAnswer,
  type PortalSign,
} from "../src/portal.ts";
import { answerQuestion, askQuestion, waitingQuestions } from "../src/questions.ts";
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

void test("a site the person says is no portal is filled as any other, and no job board", () =>
  inFolder(async (folder) => {
    const { application } = await asked(folder, ["national_sign_in"]);
    await atTime(folder, LATER, answered(application, true));
    assert.deepEqual(await routeOf(folder), ["employer_site"]);
    const site = await inStore(folder, confirmedSite(application));
    assert.deepEqual(site, { form: POSTING, sites: [POSTING] });
    assert.equal(await inStore(folder, dueTurn(application)), "fit");
    // They did not say it is the employer's, and their own Codex setup runs on such a site alone.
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
      { kind: "handoff", reason: "site_not_confirmed", message: SIGN_IN, portal: true, at },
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

void test("a site said to be no portal at that sign-in waits for Hand back, and is not asked about again", () =>
  inFolder(async (folder) => {
    const application = await met(folder);
    await atTime(folder, LATER, answered(application, true, HOST));
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
    assert.deepEqual(await routeOf(folder), ["employer_site"]);
    const again = await atTime(folder, LATER, startRun(application, "codex"));
    await atTime(folder, LATER, handOffPortal(again, SIGN_IN));
    const at = iso(LATER);
    const handoff = {
      kind: "handoff",
      reason: "site_not_confirmed",
      message: SIGN_IN,
      portal: true,
      at,
    };
    assert.deepEqual(await lastEvents(folder, application, 2), [handoff]);
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
  }));

/** The card of `application` that the feed shows last, as its button names it. */
const shownCard = async (folder: string, application: number) => {
  const events = (await inStore(folder, runsOf(application))).flatMap((run) => run.events);
  const card = events.findLast((event) => event.kind === "site");
  return { domain: card?.domain ?? "", asked: card?.at ?? "" };
};

/** Changes at `at` what the person said about the portal of `application`. */
const change = async (folder: string, application: number, confirmed: boolean, at: number) => {
  const card = await shownCard(folder, application);
  await atTime(folder, at, keepSiteAnswer(application, { ...card, confirmed, change: true }));
};

void test("the person can say it is no portal and that it is one again, and the turn that is due follows", () =>
  inFolder(async (folder) => {
    const application = await met(folder);
    await atTime(folder, LATER, answered(application, false, HOST));
    await change(folder, application, true, LATER + MINUTE);
    assert.deepEqual(await routeOf(folder), ["employer_site"]);
    assert.deepEqual(await inStore(folder, confirmedHosts(application)), [HOST]);
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
    await change(folder, application, false, LATER + 2 * MINUTE);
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
    await atTime(
      folder,
      LATER,
      keepSiteAnswer(application, { ...card, confirmed: true, change: true }),
    );
    assert.deepEqual(await routeOf(folder), ["employer_site"]);
    assert.equal(await inStore(folder, dueTurn(application)), "fit");
  }));

void test("a change is refused where the card is another, unanswered, no portal's, or its turn works", () =>
  inFolder(async (folder) => {
    const refused = async (application: number, given: object) => {
      const card = { ...(await shownCard(folder, application)), confirmed: true, ...given };
      const error = await failure(folder, keepSiteAnswer(application, { ...card, change: true }));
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

/** A run of `application` that fills and asks one question, which the person has not answered. */
const asking = async (folder: string, application: number) => {
  const run = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(folder, NOW, askQuestion(run, { question: "Which forklift can you drive?" }));
  await atTime(folder, NOW, endRun(run, "ended"));
};

/** A fill that handed its form over as ready to submit. */
const handedOver = async (folder: string, application: number) => {
  const run = await atTime(folder, NOW, startRun(application, "codex"));
  const handoff = { reason: "ready_to_submit", message: "Read it, then submit it." } as const;
  await atTime(folder, NOW, handOff(run, handoff));
  await atTime(folder, NOW, endRun(run, "ended"));
};

/** The pack turn of `application`, which keeps the CV and the answers. */
const packed = async (folder: string, application: number) => {
  const run = await atTime(folder, LATER, startRun(application, "codex"));
  await atTime(folder, LATER, preparePack(folder, run, { answers: [], note: "Attach your CV." }));
  await atTime(folder, LATER, endRun(run, "ended"));
};

/** `application` taken by hand at the sign-in its fill met, with the pack kept. */
const byHand = async (folder: string, application: number) => {
  const run = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(folder, NOW, handOffPortal(run, SIGN_IN));
  await atTime(folder, NOW, endRun(run, "ended"));
  await atTime(folder, NOW, answered(application, false, HOST));
  await packed(folder, application);
};

void test("a form handed over before the person took the portal by hand is read again once it is none", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await byHand(folder, application);
    await change(folder, application, true, LATER + MINUTE);
    await handedOver(folder, application);
    await change(folder, application, false, LATER + 2 * MINUTE);
    assert.deepEqual(await status(folder), [{ status: "ready" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "none");
    await change(folder, application, true, LATER + 3 * MINUTE);
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
  }));

void test("a question of the fill asks nothing once the person fills the portal, and asks again if it is none", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await asking(folder, application);
    await byHand(folder, application);
    assert.deepEqual(await inStore(folder, waitingQuestions(application)), []);
    assert.equal((await inStore(folder, attentionOf(application)))?.kind, "ready");
    await change(folder, application, true, LATER + MINUTE);
    const open = await inStore(folder, waitingQuestions(application));
    assert.equal(open.length, 1);
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
    await change(folder, application, false, LATER + 2 * MINUTE);
    // A phone can send its answer just as the computer goes back to by hand.
    const late = { number: open[0]?.number ?? 0, text: "A reach truck", save: false };
    await atTime(folder, LATER, answerQuestion(application, late));
    assert.deepEqual(await status(folder), [{ status: "ready" }]);
  }));

void test("by hand again after a sign-in met on the way leaves the pack ready, and not the sign-in", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await byHand(folder, application);
    await change(folder, application, true, LATER + MINUTE);
    const run = await atTime(folder, LATER, startRun(application, "codex"));
    await atTime(folder, LATER, handOffPortal(run, SIGN_IN));
    await atTime(folder, LATER, endRun(run, "ended"));
    assert.equal((await inStore(folder, attentionOf(application)))?.kind, "form");
    await change(folder, application, false, LATER + 2 * MINUTE);
    assert.deepEqual(await status(folder), [{ status: "ready" }]);
    assert.equal((await inStore(folder, attentionOf(application)))?.kind, "ready");
  }));

void test("a site said to be no portal goes on after a stop of the turn that asked, as no sign-in waits", () =>
  inFolder(async (folder) => {
    const { application, runId } = await asked(folder, ["national_sign_in"]);
    const stopped = { kind: "ended", reason: "byPerson" } as const;
    await atTime(folder, LATER, endTurn(runId, "ended", stopped));
    await atTime(folder, LATER, answered(application, true));
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
  }));

void test("a turn after that asks about the same site as any other, whatever signs it saw", () =>
  inFolder(async (folder) => {
    const { application, runId } = await asked(folder, ["national_sign_in"]);
    await atTime(folder, LATER, answered(application, true));
    await atTime(folder, LATER, askSiteSeen(runId, PORTAL, ["national_sign_in"]));
    const card = { kind: "site", address: POSTING, domain: PORTAL, at: iso(LATER) };
    assert.deepEqual(await lastEvents(folder, application, 1), [card]);
  }));
