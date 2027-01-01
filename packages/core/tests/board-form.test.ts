// The application form on a job board, which the agent fills once the person says yes to that board
// (owner, 2026-12-22). A no leaves the job to the pack the person sends by hand.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { listApplications } from "../src/applications.ts";
import { refusedSite } from "../src/fill.ts";
import { chooseCv, dueTurn, proposeCv } from "../src/fit.ts";
import {
  askSite,
  confirmedHosts,
  confirmedSite,
  employerRoute,
  proposeRoute,
  RouteNeedsAddress,
  runsOf,
  SiteNotRouted,
  startRun,
} from "../src/runs.ts";
import { approveTailoring, keepTailoring } from "../src/tailor.ts";
import { approved } from "./filling.ts";
import { atTime, failure, FIT, iso, NOW, REASONS, recorded } from "./fit-job.ts";
import { inFolder, run } from "./folder.ts";
import { storageLayer } from "../src/storage.ts";
import { answerCard } from "./site-card.ts";

// Made-up data only (AGENTS.md, rule 8).
const POSTING = "https://jobs.pinboard.example/view/4821";
const HOST = "jobs.pinboard.example";
const ON_BOARD = {
  kind: "board_form" as const,
  url: POSTING,
  evidence: "Kestrel Maps has no page of its own for this job, and Pinboard takes applications.",
};

/** An application whose job is recorded, with the site card for the board's form waiting. */
const asked = async (folder: string) => {
  const { application, runId, maps } = await recorded(folder, false);
  await atTime(folder, NOW, proposeRoute(runId, ON_BOARD));
  await atTime(folder, NOW, askSite(runId, HOST));
  return { application, runId, maps };
};

const routeOf = async (folder: string) =>
  (await run(storageLayer(folder), listApplications)).map(({ route, status }) => ({
    route,
    status,
  }));

void test("a board's form is a route with its page's address, and its site card says it is a board", () =>
  inFolder(async (folder) => {
    const { application } = await asked(folder);
    const [kept] = await run(storageLayer(folder), runsOf(application));
    const at = iso(NOW);
    assert.deepEqual(kept?.events, [
      { kind: "step", step: "foundBoardForm", detail: POSTING, at },
      { kind: "agent", text: ON_BOARD.evidence, at },
      { kind: "site", address: POSTING, domain: HOST, board: true, at },
    ]);
    assert.deepEqual(await routeOf(folder), [{ route: "board_form", status: "needs_you" }]);
    assert.deepEqual(await run(storageLayer(folder), confirmedHosts(application)), []);
  }));

void test("an older build reads a board's form as a job on a board only, which gets the pack", () =>
  inFolder(async (folder) => {
    await asked(folder);
    const kept = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return yield* sql<{ route: string; url: string }>`
        SELECT route, apply_url AS url FROM applications
      `;
    });
    assert.deepEqual(
      (await run(storageLayer(folder), kept)).map((row) => ({ ...row })),
      [{ route: "board_only", url: POSTING }],
    );
  }));

void test("a route an older build wrote over a board's form is not read as that form", () =>
  inFolder(async (folder) => {
    await asked(folder);
    // An older build writes the route and its address, and knows no mark to clear.
    const older = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`UPDATE applications SET route = 'board_only', apply_url = NULL`;
    });
    await run(storageLayer(folder), older);
    assert.deepEqual(await routeOf(folder), [{ route: "board_only", status: "needs_you" }]);
  }));

void test("a board's form with no address is refused, and so is a card for another host", () =>
  inFolder(async (folder) => {
    const { runId } = await recorded(folder, false);
    const bare = proposeRoute(runId, { kind: "board_form", evidence: "A board." });
    assert.ok((await failure(folder, bare)) instanceof RouteNeedsAddress);
    await atTime(folder, NOW, proposeRoute(runId, ON_BOARD));
    const other = askSite(runId, "pinboard.example");
    assert.ok((await failure(folder, other)) instanceof SiteNotRouted);
  }));

void test("a yes to the board confirms its host, and the CV comes next, then the fill on that form", () =>
  inFolder(async (folder) => {
    const { application } = await asked(folder);
    const due = () => atTime(folder, NOW, dueTurn(application));
    assert.equal(await due(), "none");
    await atTime(folder, NOW, answerCard(application, { domain: HOST, confirmed: true }));
    assert.equal(await due(), "fit");
    const site = await run(storageLayer(folder), confirmedSite(application));
    assert.deepEqual(site, { form: POSTING, sites: [POSTING] });
    // The person's own Codex setup runs only on an employer's site they confirmed.
    const { address } = await run(storageLayer(folder), employerRoute(application));
    assert.equal(address, undefined);
  }));

void test("a yes to a board stays a board's when the agent then calls the page the employer's", () =>
  inFolder(async (folder) => {
    const { application, runId } = await asked(folder);
    await atTime(folder, NOW, answerCard(application, { domain: HOST, confirmed: true }));
    const evidence = "The posting takes the application itself.";
    const relabeled = { kind: "employer_site" as const, url: POSTING, evidence };
    await atTime(folder, NOW, proposeRoute(runId, relabeled));
    // Only the person's yes on an employer's card lets their own Codex setup run there.
    const { sites } = await run(storageLayer(folder), employerRoute(application));
    assert.deepEqual(sites, []);
  }));

void test("a yes to an employer's site is no yes to a board's form on the same host", () =>
  inFolder(async (folder) => {
    const { application, runId } = await recorded(folder, false);
    const due = () => atTime(folder, NOW, dueTurn(application));
    const employers = { ...ON_BOARD, kind: "employer_site" as const };
    await atTime(folder, NOW, proposeRoute(runId, employers));
    await atTime(folder, NOW, askSite(runId, HOST));
    await atTime(folder, NOW, answerCard(application, { domain: HOST, confirmed: true }));
    assert.equal(await due(), "fit");
    await atTime(folder, NOW, proposeRoute(runId, ON_BOARD));
    assert.equal(await due(), "job");
    await atTime(folder, NOW, askSite(runId, HOST));
    await atTime(folder, NOW, answerCard(application, { domain: HOST, confirmed: true }));
    assert.equal(await due(), "fit");
  }));

void test("a no to an employer's site is remembered until another site is asked about, and a no to a board is not one", () =>
  inFolder(async (folder) => {
    const { application, runId } = await recorded(folder, false);
    const evidence = "The careers page links here.";
    const refused = () => run(storageLayer(folder), refusedSite(application));
    const ask = async (host: string, board: boolean) => {
      const kind = board ? ("board_form" as const) : ("employer_site" as const);
      await atTime(folder, NOW, proposeRoute(runId, { kind, url: `https://${host}/4`, evidence }));
      await atTime(folder, NOW, askSite(runId, host));
    };
    const no = (domain: string) =>
      atTime(folder, NOW, answerCard(application, { domain, confirmed: false }));
    assert.equal(await refused(), undefined);
    await ask("kestrel.example", false);
    assert.equal(await refused(), undefined);
    await no("kestrel.example");
    assert.equal(await refused(), "https://kestrel.example/4");
    await ask(HOST, true);
    assert.equal(await refused(), undefined);
    await no(HOST);
    assert.equal(await refused(), undefined);
  }));

void test("with the CV approved, a board's form is due its fill, as an employer's is", () =>
  inFolder(async (folder) => {
    const application = await approved(folder, ON_BOARD);
    assert.equal(await run(storageLayer(folder), dueTurn(application)), "fill");
  }));

void test("a no to the board leaves the job to the pack, with no new search for a page", () =>
  inFolder(async (folder) => {
    const { application, runId, maps } = await asked(folder);
    await atTime(folder, NOW, answerCard(application, { domain: HOST, confirmed: false }));
    assert.deepEqual(await routeOf(folder), [{ route: "board_only", status: "in_progress" }]);
    assert.deepEqual(await run(storageLayer(folder), confirmedHosts(application)), []);
    const kept = await run(
      storageLayer(folder),
      Effect.map(runsOf(application), (all) => all[0]),
    );
    assert.deepEqual(kept?.events.at(-1), { kind: "siteAnswer", confirmed: false, at: iso(NOW) });
    assert.equal(await atTime(folder, NOW, dueTurn(application)), "fit");
    await atTime(folder, NOW, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
    await atTime(folder, NOW, chooseCv(application, maps, "en"));
    const tailoring = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, keepTailoring(tailoring, []));
    await atTime(folder, NOW, approveTailoring(application, [], "maps.pdf"));
    assert.equal(await atTime(folder, NOW, dueTurn(application)), "pack");
  }));
