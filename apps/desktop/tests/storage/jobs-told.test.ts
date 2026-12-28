// When the page hears that an application took a job, or gave it back (ARCHITECTURE §6.4). Real SQLite.
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { jobsTold } from "../../src/main/jobs-told.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { tempFolder } from "../temp-folder.ts";

void test("the page hears as an application begins, finds its form or goes, and at no other step", async () => {
  const workspace = openWorkspace(join(tempFolder("jobs-told"), "data"));
  let times = 0;
  const changed = jobsTold(workspace, () => {
    times += 1;
  });
  const job = { company: null, roleTitle: null, location: null, status: "in_progress" } as const;
  const sourceUrl = "https://jobs.lever.co/kestrel-maps/k-1";
  const id = await workspace(addApplication({ ...job, sourceUrl }));
  await changed(id);
  assert.equal(times, 1);
  const runs = (statement: (sql: SqlClient.SqlClient) => Effect.Effect<unknown, unknown>) =>
    workspace(Effect.flatMap(SqlClient.SqlClient, statement));
  // A step of its agent, as each act of a fill is one.
  await runs((sql) => sql`UPDATE applications SET status = 'needs_you' WHERE id = ${id}`);
  await changed(id);
  await changed(id);
  assert.equal(times, 1);
  const form = "https://jobs.lever.co/kestrel-maps/k-1/apply";
  await runs((sql) => sql`UPDATE applications SET apply_url = ${form} WHERE id = ${id}`);
  await changed(id);
  assert.equal(times, 2);
  await runs((sql) => sql`DELETE FROM applications WHERE id = ${id}`);
  await changed(id);
  assert.equal(times, 3);
});
