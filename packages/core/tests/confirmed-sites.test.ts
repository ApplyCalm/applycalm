// Listing and revoking confirmed employer sites across applications, and atomic SQLite backups.
import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { Effect, Exit, References, Schema } from "effect";
import { addApplication, type ApplicationStatus, recordJob } from "../src/applications.ts";
import {
  askSite,
  confirmedHosts,
  confirmedSite,
  employerRoute,
  listConfirmedSites,
  proposeRoute,
  revokeConfirmedSite,
  RouteProposal,
  startRun,
} from "../src/runs.ts";
import { backupDatabase, DATABASE_FILE, storageLayer } from "../src/storage.ts";
import { moveApplication } from "../src/tracking.ts";
import { inFolder, run } from "./folder.ts";
import { keptMode } from "./kept-mode.ts";
import { answerCard } from "./site-card.ts";

const NEW = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://orchard-lane.example/jobs/0",
  status: "in_progress" as const,
};

const confirmApplicationSite = (sourceUrl: string, domain: string, applyUrl: string) =>
  Effect.gen(function* () {
    const appId = yield* addApplication({
      company: null,
      roleTitle: null,
      location: null,
      sourceUrl,
      status: "in_progress",
    });
    const runId = yield* startRun(appId, "codex");
    yield* proposeRoute(runId, {
      kind: "employer_site",
      url: applyUrl,
      evidence: `Apply form is hosted on ${domain}.`,
    });
    yield* askSite(runId, domain);
    yield* answerCard(appId, { domain, confirmed: true });
    return appId;
  });

void test("a route's employer page is read only on the employer's site, with the cards on hosts still held (Question 104)", () =>
  inFolder(async (folder) => {
    const job = {
      company: "Orchard Lane",
      role: "Product Designer",
      description: "Design.",
      language: "en",
    };
    const onSite = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const routed = function* (sourceUrl: string, route: Parameters<typeof proposeRoute>[1]) {
          const appId = yield* addApplication({ ...NEW, sourceUrl });
          yield* recordJob(folder, appId, job);
          yield* proposeRoute(yield* startRun(appId, "codex"), route);
          return yield* employerRoute(appId);
        };
        const board = { kind: "board_only" as const, evidence: "Only a board lists it." };
        const email = { kind: "email" as const, evidence: "The posting says to email the CV." };
        const site = {
          kind: "employer_site" as const,
          url: "https://apply.cedar.example/form",
          evidence: "Its careers page.",
        };
        const unconfirmed = yield* routed("https://cedar.example/jobs/3", site);
        const confirmed = yield* confirmApplicationSite(
          "https://orchard-lane.example/jobs/4",
          "boards.orchard-lane.example",
          "https://boards.orchard-lane.example/apply",
        );
        yield* recordJob(folder, confirmed, job);
        const held = yield* employerRoute(confirmed);
        const row = (yield* listConfirmedSites).find((each) => each.applicationId === confirmed);
        if (row !== undefined) yield* revokeConfirmedSite(row.id);
        const revoked = yield* employerRoute(confirmed);
        const unrouted = yield* addApplication({
          ...NEW,
          sourceUrl: "https://cedar.example/jobs/5",
        });
        return {
          board: yield* routed("https://cedar.example/jobs/1", board),
          email: yield* routed("https://cedar.example/jobs/2", email),
          unconfirmed,
          held,
          revoked,
          unrouted: yield* employerRoute(unrouted),
        };
      }),
    );
    const boards = "https://boards.orchard-lane.example/apply";
    const none = { address: undefined, sites: [] };
    assert.deepEqual(onSite, {
      board: none,
      email: none,
      unconfirmed: { address: "https://apply.cedar.example/form", sites: [] },
      held: { address: boards, sites: [boards] },
      revoked: { address: boards, sites: [] },
      unrouted: none,
    });
  }));

void test("listConfirmedSites lists in-work confirmed domains and protects applied records", () =>
  inFolder(async (folder) => {
    const result = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const activeId = yield* confirmApplicationSite(
          "https://orchard-lane.example/jobs/1",
          "boards.orchard-lane.example",
          "https://boards.orchard-lane.example/apply",
        );
        yield* recordJob(folder, activeId, {
          company: "Orchard Lane",
          role: "Product Designer",
          description: "Design product workflows.",
          language: "en",
        });
        const appliedId = yield* confirmApplicationSite(
          "https://cedar.example/jobs/2",
          "apply.cedar.example",
          "https://apply.cedar.example/form",
        );
        const appliedSiteRow = (yield* listConfirmedSites).find(
          (row) => row.applicationId === appliedId,
        );
        yield* moveApplication(appliedId, "applied");

        const listed = yield* listConfirmedSites;
        assert.equal(listed.length, 1);
        const [first] = listed;
        assert.equal(first?.domain, "boards.orchard-lane.example");
        assert.equal(first?.company, "Orchard Lane");
        assert.equal(first?.roleTitle, "Product Designer");
        if (first === undefined || appliedSiteRow === undefined)
          throw new Error("expected confirmed site rows");

        yield* revokeConfirmedSite(appliedSiteRow.id);
        assert.deepEqual(yield* confirmedHosts(appliedId), ["apply.cedar.example"]);
        yield* revokeConfirmedSite(first.id);
        return { after: yield* listConfirmedSites, hosts: yield* confirmedHosts(activeId) };
      }),
    );
    assert.deepEqual(result.after, []);
    assert.deepEqual(result.hosts, []);
  }));

// The guard reads a page's host without the dot that may end it, so a route names its host
// without one, and every host the person confirms is written as the guard reads it.
const routes = (url: string) =>
  Exit.isSuccess(
    Schema.decodeUnknownExit(RouteProposal)({ kind: "employer_site", url, evidence: "Its form." }),
  );

void test("a route whose address's host ends in a dot is refused", () => {
  assert.equal(routes("https://apply.orchard-lane.example./form"), false);
  // A host of a dot alone would be read as no host at all.
  assert.equal(routes("https://./form"), false);
  assert.equal(routes("https://apply.orchard-lane.example/form"), true);
});

const ORCHARD_FORM = "https://apply.orchard-lane.example/jobs/12/apply";

/** The form the fill of `appId` starts on. */
const formOf = (appId: number) => Effect.map(confirmedSite(appId), (site) => site.form);

void test("a no to a later card on the confirmed host leaves the application no confirmed form", () =>
  inFolder(async (folder) => {
    const forms = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const host = "apply.orchard-lane.example";
        const appId = yield* confirmApplicationSite(
          "https://jobs.example.com/3",
          host,
          ORCHARD_FORM,
        );
        const first = yield* formOf(appId);
        // The agent asks again about another form on the same host, and the person says no.
        const runId = yield* startRun(appId, "codex");
        const other = "https://apply.orchard-lane.example/jobs/99/apply";
        yield* proposeRoute(runId, { kind: "employer_site", url: other, evidence: "Another." });
        yield* askSite(runId, host);
        const waiting = yield* formOf(appId);
        yield* answerCard(appId, { domain: host, confirmed: false });
        return [first, waiting, yield* formOf(appId)];
      }),
    );
    // The no unconfirms the host, so the fill turn opens no form the person turned down.
    assert.deepEqual(forms, [ORCHARD_FORM, ORCHARD_FORM, undefined]);
  }));

const askAndAnswer = (appId: number, url: string, confirmed: boolean) =>
  Effect.gen(function* () {
    const runId = yield* startRun(appId, "codex");
    yield* proposeRoute(runId, { kind: "employer_site", url, evidence: "Another." });
    yield* askSite(runId, new URL(url).hostname);
    yield* answerCard(appId, { domain: new URL(url).hostname, confirmed });
    return yield* formOf(appId);
  });

void test("the confirmed form is the last card confirmed on a host the person has not turned down since", () =>
  inFolder(async (folder) => {
    const forms = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const appId = yield* confirmApplicationSite(
          "https://jobs.example.com/5",
          "apply.orchard-lane.example",
          ORCHARD_FORM,
        );
        const elsewhere = "https://careers.birch-mill.example/apply/7";
        return [
          yield* askAndAnswer(appId, elsewhere, false),
          yield* askAndAnswer(appId, elsewhere, true),
          yield* askAndAnswer(appId, elsewhere, false),
        ];
      }),
    );
    // A no on another host leaves the first host's form, and takes back only that host's yes.
    assert.deepEqual(forms, [
      ORCHARD_FORM,
      "https://careers.birch-mill.example/apply/7",
      ORCHARD_FORM,
    ]);
  }));

void test("a host the person revoked in Settings gives the form of a host still confirmed, and with none left the last card's", () =>
  inFolder(async (folder) => {
    const forms = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const appId = yield* confirmApplicationSite(
          "https://jobs.example.com/6",
          "apply.orchard-lane.example",
          ORCHARD_FORM,
        );
        const birch = "https://careers.birch-mill.example/apply/7";
        const confirmed = [yield* askAndAnswer(appId, birch, true)];
        const revoke = (domain: string) =>
          Effect.gen(function* () {
            const rows = yield* listConfirmedSites;
            const row = rows.find((each) => each.applicationId === appId && each.domain === domain);
            if (row !== undefined) yield* revokeConfirmedSite(row.id);
            return yield* formOf(appId);
          });
        confirmed.push(yield* revoke("careers.birch-mill.example"));
        confirmed.push(yield* revoke("apply.orchard-lane.example"));
        return confirmed;
      }),
    );
    // With no host left, the guard refuses the form's host and the agent hands the tab over.
    assert.deepEqual(forms, [
      "https://careers.birch-mill.example/apply/7",
      ORCHARD_FORM,
      "https://careers.birch-mill.example/apply/7",
    ]);
  }));

/** Revokes in Settings the host `domain` of application `appId`. */
const revokeHost = (appId: number, domain: string) =>
  Effect.gen(function* () {
    const rows = yield* listConfirmedSites;
    const row = rows.find((each) => each.applicationId === appId && each.domain === domain);
    if (row === undefined) return yield* Effect.die(new Error(`${domain} is not confirmed`));
    return yield* revokeConfirmedSite(row.id);
  });

void test("a fill's sites are the last card the person confirmed on each host they still hold", () =>
  inFolder(async (folder) => {
    const birch = "https://careers.birch-mill.example/apply/7";
    const later = "https://apply.orchard-lane.example:8443/jobs/12/apply";
    const birchAgain = "http://careers.birch-mill.example/apply/8";
    const steps = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const orchard = "apply.orchard-lane.example";
        const appId = yield* confirmApplicationSite(
          "https://jobs.example.com/12",
          orchard,
          ORCHARD_FORM,
        );
        yield* askAndAnswer(appId, birch, true);
        const read = [yield* confirmedSite(appId)];
        yield* askAndAnswer(appId, later, true);
        read.push(yield* confirmedSite(appId));
        yield* revokeHost(appId, "careers.birch-mill.example");
        read.push(yield* confirmedSite(appId));
        yield* askAndAnswer(appId, birchAgain, true);
        read.push(yield* confirmedSite(appId));
        yield* askAndAnswer(appId, "https://apply.orchard-lane.example/jobs/13/apply", false);
        read.push(yield* confirmedSite(appId));
        yield* revokeHost(appId, "careers.birch-mill.example");
        read.push(yield* confirmedSite(appId));
        return read;
      }),
    );
    // A later card on a host takes its place, and a host revoked or turned down gives the fill none.
    assert.deepEqual(steps, [
      { form: birch, sites: [ORCHARD_FORM, birch] },
      { form: later, sites: [birch, later] },
      { form: later, sites: [later] },
      { form: birchAgain, sites: [later, birchAgain] },
      { form: birchAgain, sites: [birchAgain] },
      { form: birchAgain, sites: [] },
    ]);
  }));

const OUT_OF_WORK: readonly ApplicationStatus[] = ["applied", "archived", "inbox"];

void test("a no to a card left waiting while the application is out of work unconfirms its host, as at work", () =>
  inFolder(async (folder) => {
    const hosts = await run(
      storageLayer(folder),
      Effect.forEach(OUT_OF_WORK, (status, at) =>
        Effect.gen(function* () {
          const host = "apply.orchard-lane.example";
          const job = `https://jobs.example.com/8${at}`;
          const appId = yield* confirmApplicationSite(job, host, ORCHARD_FORM);
          const runId = yield* startRun(appId, "codex");
          const other = "https://apply.orchard-lane.example/jobs/98/apply";
          yield* proposeRoute(runId, { kind: "employer_site", url: other, evidence: "Another." });
          yield* askSite(runId, host);
          yield* moveApplication(appId, status);
          yield* answerCard(appId, { domain: host, confirmed: false });
          // Back at work, the host the person turned down takes no typing and no fill moves.
          yield* moveApplication(appId, "in_progress");
          return yield* confirmedHosts(appId);
        }),
      ),
    );
    assert.deepEqual(hosts, [[], [], []]);
  }));

void test("the confirmed form and sites read beside a yes to a revoked host's new card are both from before the yes or after it", () =>
  inFolder(async (folder) => {
    const larkspur = "https://apply.larkspur.example/form";
    const alder = "careers.alder.example";
    const fresh = "https://careers.alder.example/new";
    const site = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const job = "https://jobs.example.com/10";
        const appId = yield* confirmApplicationSite(job, "apply.larkspur.example", larkspur);
        yield* askAndAnswer(appId, "https://careers.alder.example/old", true);
        const rows = yield* listConfirmedSites;
        const row = rows.find((each) => each.applicationId === appId && each.domain === alder);
        if (row === undefined) return yield* Effect.die(new Error("alder is not confirmed"));
        yield* revokeConfirmedSite(row.id);
        const runId = yield* startRun(appId, "codex");
        yield* proposeRoute(runId, { kind: "employer_site", url: fresh, evidence: "Another." });
        yield* askSite(runId, alder);
        const yes = answerCard(appId, { domain: alder, confirmed: true });
        const both = Effect.all([confirmedSite(appId), yes], { concurrency: "unbounded" });
        const [read] = yield* Effect.provideService(both, References.MaxOpsBeforeYield, 1);
        return read;
      }),
    );
    const before = { form: larkspur, sites: [larkspur] };
    const after = { form: fresh, sites: [larkspur, fresh] };
    assert.ok(
      [before, after].some((pair) => JSON.stringify(pair) === JSON.stringify(site)),
      JSON.stringify(site),
    );
  }));

void test("the confirmed form is read while the tool server's connection holds a write", () =>
  inFolder(async (folder) => {
    const larkspur = "https://apply.larkspur.example/form";
    const form = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const job = "https://jobs.example.com/11";
        const appId = yield* confirmApplicationSite(job, "apply.larkspur.example", larkspur);
        const other = new DatabaseSync(join(folder, DATABASE_FILE));
        other.exec("BEGIN IMMEDIATE");
        const done = Effect.sync(() => {
          other.exec("ROLLBACK");
          other.close();
        });
        return yield* formOf(appId).pipe(Effect.ensuring(done));
      }),
    );
    assert.equal(form, larkspur);
  }));

void test("an application whose card the person never confirmed has no confirmed form", () =>
  inFolder(async (folder) => {
    const form = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const appId = yield* addApplication({
          company: null,
          roleTitle: null,
          location: null,
          sourceUrl: "https://jobs.example.com/4",
          status: "in_progress",
        });
        const runId = yield* startRun(appId, "codex");
        yield* proposeRoute(runId, {
          kind: "employer_site",
          url: ORCHARD_FORM,
          evidence: "Its form.",
        });
        yield* askSite(runId, "apply.orchard-lane.example");
        return yield* formOf(appId);
      }),
    );
    assert.equal(form, undefined);
  }));

void test("backupDatabase writes a private 0600 single-file SQLite backup", () =>
  inFolder(async (folder) => {
    const backupFile = join(folder, "backup.db");
    await run(storageLayer(folder), backupDatabase(backupFile));
    assert.ok(existsSync(backupFile));
    assert.equal(statSync(backupFile).mode & 0o777, keptMode(0o600));
  }));
