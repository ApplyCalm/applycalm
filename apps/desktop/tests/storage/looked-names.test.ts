// The names the feed gives to the applications an agent looked at (ARCHITECTURE §3.6).
import assert from "node:assert/strict";
import { test } from "node:test";
import { join } from "node:path";
import { addApplication, listApplications } from "@applycalm/core/applications";
import { deleteApplication } from "@applycalm/core/delete";
import { withLookedNames } from "../../src/main/looked-names.ts";
import { inWorkspace } from "../storage/job-run-setup.ts";

void test("a look names each application as it is now, and one deleted since leaves its id alone", () =>
  inWorkspace(async (workspace, folder) => {
    const named = { location: null, sourceUrl: null, status: "needs_you" as const };
    const kept = await workspace(
      addApplication({ ...named, company: "Harbor Grid", roleTitle: "Designer" }),
    );
    const gone = await workspace(
      addApplication({ ...named, company: "Lumen Press", roleTitle: null }),
    );
    await workspace(deleteApplication(folder, gone, join(folder, "aside")));
    const at = "2026-12-24T09:00:00.000Z";
    const look = { kind: "lookedAt", how: "found", applications: [gone, kept], at } as const;
    const other = { kind: "agent", text: "Lumen Press", at } as const;
    assert.deepEqual(withLookedNames([other, look], await workspace(listApplications)), [
      other,
      { ...look, named: [{ id: kept, company: "Harbor Grid", role: "Designer" }] },
    ]);
  }));
