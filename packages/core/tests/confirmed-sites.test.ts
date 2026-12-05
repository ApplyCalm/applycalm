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
import { inFolder, run } from "./folder.ts";

void test("listConfirmedSites lists confirmed employer domains and revokeConfirmedSite removes one", () =>
  inFolder(async (folder) => {
    const result = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const appId = yield* addApplication({
          company: null,
          roleTitle: null,
          location: null,
          sourceUrl: "https://orchard-lane.example/jobs/1",
          status: "in_progress",
        });
        yield* recordJob(folder, appId, {
          company: "Orchard Lane",
          role: "Product Designer",
          description: "Design product workflows.",
          fit: { strengths: ["Strong match"], gaps: [] },
        });
        const runId = yield* startRun(appId, "codex");
        yield* proposeRoute(runId, {
          kind: "employer_site",
          url: "https://boards.orchard-lane.example/apply",
          evidence: "Apply form is hosted on boards.orchard-lane.example.",
        });
        yield* askSite(runId, "boards.orchard-lane.example");
        yield* answerSite(appId, { domain: "boards.orchard-lane.example", confirmed: true });

        const before = yield* listConfirmedSites;
        assert.equal(before.length, 1);
        const [first] = before;
        assert.equal(first?.domain, "boards.orchard-lane.example");
        assert.equal(first?.company, "Orchard Lane");
        assert.equal(first?.roleTitle, "Product Designer");
        assert.equal(first?.applicationId, appId);

        const backupFile = join(folder, "backup.db");
        yield* backupDatabase(backupFile);
        assert.ok(existsSync(backupFile));
        assert.equal(statSync(backupFile).mode & 0o777, 0o600);

        if (first === undefined) throw new Error("expected confirmed site");
        yield* revokeConfirmedSite(first.id);
        const after = yield* listConfirmedSites;
        const hosts = yield* confirmedHosts(appId);
        return { after, hosts };
      }),
    );
    assert.deepEqual(result.after, []);
    assert.deepEqual(result.hosts, []);
  }));
