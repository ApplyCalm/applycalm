// The names the feed gives to the applications an agent looked at or suggested (ARCHITECTURE §3.6).
import assert from "node:assert/strict";
import { test } from "node:test";
import { join } from "node:path";
import { addApplication, listApplications } from "@applycalm/core/applications";
import { deleteApplication } from "@applycalm/core/delete";
import { listKin } from "@applycalm/core/forks";
import { knownNames, withLookedNames, withWriters } from "../../src/main/looked-names.ts";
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
    const yes = (added: number) =>
      ({ kind: "approvalAnswer", number: 1, answer: "allowed", added, at }) as const;
    const grid = { id: kept, company: "Harbor Grid", role: "Designer" };
    const names = knownNames(await workspace(listApplications), await workspace(listKin));
    assert.deepEqual(withLookedNames([other, look, yes(kept), yes(gone)], names), [
      other,
      { ...look, named: [grid] },
      { ...yes(kept), named: grid },
      yes(gone),
    ]);
    const sends = (to: number) =>
      ({ kind: "approval", number: 1, asks: "message", to, at }) as const;
    assert.deepEqual(withLookedNames([sends(kept), sends(gone)], names), [
      { ...sends(kept), named: grid },
      sends(gone),
    ]);
    const messages = [{ text: "Mine" }, { text: "Theirs", by: kept }, { text: "Gone", by: 0 }];
    assert.deepEqual(withWriters(messages, names), [
      { text: "Mine" },
      { text: "Theirs", by: kept, writer: grid },
      { text: "Gone", by: 0 },
    ]);
  }));
