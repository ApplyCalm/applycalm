import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { folderOf, keepPictures } from "@applycalm/core/attachments";
import { endRun, proposeRoute, startRun } from "@applycalm/core/runs";
import { jobDocument } from "../../src/main/job-document.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";

void test("Copy writes exactly the preview and refuses it once the saved text changes", async () => {
  const folder = testFolder("job-document");
  const workspace = openWorkspace(folder);
  const id = await workspace(
    addApplication({
      company: null,
      roleTitle: null,
      location: null,
      sourceUrl: "https://jobs.example.com/maps",
      status: "in_progress",
    }),
  );
  await workspace(
    recordJob(folder, id, {
      company: "Kestrel Maps",
      role: "Engineer",
      description: "Work on delivery maps.",
    }),
  );
  const run = await workspace(startRun(id, "codex"));
  await workspace(proposeRoute(run, { kind: "board_only", evidence: "Only on this board." }));
  await workspace(endRun(run, "ended"));
  const text = "رنا مثال\n  Example <b>literal</b>\n";
  await workspace(keepPictures(folder, id, "Compare.", [{ name: "example.pdf", size: 550, text }]));
  const ask = { application: String(id), document: 1 };
  const destination = join(folder, "copied.txt");
  const write = (value: string) => writeFile(destination, value, { flag: "wx" });
  assert.equal(await jobDocument(workspace, folder, ask, write), text);
  assert.equal(existsSync(destination), false);
  const copy = { ...ask, copy: text };
  assert.equal(await jobDocument(workspace, folder, copy, write), text);
  assert.equal(await readFile(destination, "utf8"), text);
  await assert.rejects(jobDocument(workspace, folder, copy, write), { code: "EEXIST" });
  await writeFile(join(folderOf(folder, id), "1.txt"), "Changed");
  assert.equal(await jobDocument(workspace, folder, copy, write), null);
  assert.equal(await readFile(destination, "utf8"), text);
});
