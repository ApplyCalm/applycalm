// Listing and revoking confirmed employer sites across applications, and atomic SQLite backups.
import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Effect, Exit, Schema } from "effect";
import { addApplication, recordJob } from "../src/applications.ts";
import {
  answerSite,
  askSite,
  confirmedForm,
  confirmedHosts,
  listConfirmedSites,
  proposeRoute,
  revokeConfirmedSite,
  RouteProposal,
  startRun,
} from "../src/runs.ts";
import { backupDatabase, storageLayer } from "../src/storage.ts";
import { moveApplication } from "../src/tracking.ts";
import { inFolder, run } from "./folder.ts";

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
    yield* answerSite(appId, { domain, confirmed: true });
    return appId;
  });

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
        const first = yield* confirmedForm(appId);
        // The agent asks again about another form on the same host, and the person says no.
        const runId = yield* startRun(appId, "codex");
        const other = "https://apply.orchard-lane.example/jobs/99/apply";
        yield* proposeRoute(runId, { kind: "employer_site", url: other, evidence: "Another." });
        yield* askSite(runId, host);
        const waiting = yield* confirmedForm(appId);
        yield* answerSite(appId, { domain: host, confirmed: false });
        return [first, waiting, yield* confirmedForm(appId)];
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
    yield* answerSite(appId, { domain: new URL(url).hostname, confirmed });
    return yield* confirmedForm(appId);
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
            return yield* confirmedForm(appId);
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

void test("a no to a card left waiting after the move to Applied keeps the site of the sent application's record", () =>
  inFolder(async (folder) => {
    const hosts = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const host = "apply.orchard-lane.example";
        const appId = yield* confirmApplicationSite(
          "https://jobs.example.com/8",
          host,
          ORCHARD_FORM,
        );
        const runId = yield* startRun(appId, "codex");
        const other = "https://apply.orchard-lane.example/jobs/98/apply";
        yield* proposeRoute(runId, { kind: "employer_site", url: other, evidence: "Another." });
        yield* askSite(runId, host);
        yield* moveApplication(appId, "applied");
        yield* answerSite(appId, { domain: host, confirmed: false });
        return yield* confirmedHosts(appId);
      }),
    );
    assert.deepEqual(hosts, ["apply.orchard-lane.example"]);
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
        return yield* confirmedForm(appId);
      }),
    );
    assert.equal(form, undefined);
  }));

void test("backupDatabase writes a private 0600 single-file SQLite backup", () =>
  inFolder(async (folder) => {
    const backupFile = join(folder, "backup.db");
    await run(storageLayer(folder), backupDatabase(backupFile));
    assert.ok(existsSync(backupFile));
    assert.equal(statSync(backupFile).mode & 0o777, 0o600);
  }));
