// Listing and revoking confirmed employer sites across applications, and atomic SQLite backups.
import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Effect } from "effect";
import { addApplication, recordJob } from "../src/applications.ts";
import {
  answerSite,
  askSite,
  confirmedHosts,
  listConfirmedSites,
  proposeRoute,
  revokeConfirmedSite,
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

// The guard reads a page's host without the dot that may end it, so the confirmed hosts it
// compares with are read the same way (council on fill-stays-on-site).
void test("a confirmed host written with a dot at its end is read without the dot", () =>
  inFolder(async (folder) => {
    const hosts = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const appId = yield* confirmApplicationSite(
          "https://jobs.example.com/orchard-lane/3",
          "apply.orchard-lane.example.",
          "https://apply.orchard-lane.example./form",
        );
        return yield* confirmedHosts(appId);
      }),
    );
    assert.deepEqual(hosts, ["apply.orchard-lane.example"]);
  }));

void test("backupDatabase writes a private 0600 single-file SQLite backup", () =>
  inFolder(async (folder) => {
    const backupFile = join(folder, "backup.db");
    await run(storageLayer(folder), backupDatabase(backupFile));
    assert.ok(existsSync(backupFile));
    assert.equal(statSync(backupFile).mode & 0o777, 0o600);
  }));
