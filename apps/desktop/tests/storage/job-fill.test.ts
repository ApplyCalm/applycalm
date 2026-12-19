// A fill turn's moves keep to the form it started on (ARCHITECTURE §4.4): once the person takes
// that form's host back during the turn, its moves are refused as taken back, even while a host
// they confirmed before is still held (council of fill-goes-on).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { decideNavigate } from "@applycalm/browser-engine/guard/navigate";
import { listConfirmedSites, revokeConfirmedSite } from "@applycalm/core/runs";
import { fillingTurn } from "../../src/main/job-fill.ts";
import type { NextTurns } from "../../src/main/job-next.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { approvedFill, LINK, ORCHARD } from "./approved-fill.ts";

const BIRCH = "https://careers.birch-mill.example/apply/7";

void test("a fill turn whose form's host the person took back refuses its moves as taken back, with an older host held", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-fill-"));
  try {
    const workspace = openWorkspace(folder);
    const application = await approvedFill(workspace, folder, [ORCHARD, BIRCH]);
    const next: NextTurns = {
      workspace,
      folder,
      changed: () => undefined,
      playbooks: [],
      appLanguage: () => "en",
      runTurn: () => Promise.resolve(false),
      runIfIdle: () => Promise.resolve(false),
    };
    const { fillSite } = await fillingTurn(next, application, LINK);
    assert.equal((await fillSite?.())?.form, BIRCH);
    // The person takes Birch's host back in Settings while the agent fills its form.
    const rows = await workspace(listConfirmedSites);
    const birch = rows.find((row) => row.domain === "careers.birch-mill.example");
    assert.ok(birch);
    await workspace(revokeConfirmedSite(birch.id));
    const filling = await fillSite?.();
    assert.ok(filling);
    assert.deepEqual(filling, { sites: [ORCHARD], form: BIRCH });
    const page = { jobLink: LINK, links: new Map<string, string>(), namedHosts: [], filling };
    assert.deepEqual(decideNavigate({ kind: "confirmed-form" }, page), {
      verdict: "refuse",
      reason: "form_taken_back",
    });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
