import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile, rename, symlink, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { folderOf, keepPictures, toldAfterSite } from "@applycalm/core/attachments";
import { endRun, proposeRoute, startRun } from "@applycalm/core/runs";
import { jobDocument } from "../../src/main/job-document.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";

async function saved(name: string) {
  const folder = testFolder(name);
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
      language: "en",
    }),
  );
  const run = await workspace(startRun(id, "codex"));
  await workspace(proposeRoute(run, { kind: "board_only", evidence: "Only on this board." }));
  await workspace(endRun(run, "ended"));
  const text = "رنا مثال\n  Example <b>literal</b>\n";
  await workspace(keepPictures(folder, id, "Compare.", [{ name: "example.pdf", size: 550, text }]));
  const ask = { application: String(id), document: 1 };
  return { workspace, folder, ask, id, text };
}

void test("Copy writes exactly the preview and refuses it once the saved text changes", async () => {
  const { workspace, folder, ask, id, text } = await saved("job-document");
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

void test("Copy finishes the first document before reading the second", async () => {
  const { workspace, folder, id, ask, text } = await saved("document-order");
  const next = { name: "second.pdf", size: 130, text: "Second" };
  await workspace(keepPictures(folder, id, "Next.", [next]));
  const destination = join(folder, "copies.txt");
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let pending = false;
  const read: Workspace = (query) => {
    assert.equal(pending, false, "The previous copy is still writing");
    return workspace(query);
  };
  const write = async (value: string) => {
    pending = true;
    started.resolve();
    await release.promise;
    await writeFile(destination, value, { flag: "a" });
    pending = false;
  };
  const first = jobDocument(read, folder, { ...ask, copy: text }, write);
  await Promise.race([started.promise, first.then(() => assert.fail("Missing copy"))]);
  const second = jobDocument(read, folder, { ...ask, document: 2, copy: next.text }, write);
  release.resolve();
  assert.deepEqual(await Promise.all([first, second]), [text, next.text]);
  assert.equal(await readFile(destination, "utf8"), text + next.text);
});

for (const kind of ["file", "folder"] as const) {
  void test(`Preview refuses a linked ${kind}`, async () => {
    const { workspace, folder, id, ask } = await saved(`document-link-${kind}`);
    const dir = folderOf(folder, id);
    const source = kind === "file" ? join(dir, "1.txt") : dir;
    const moved = join(folder, "moved");
    await rename(source, moved);
    await symlink(moved, source, kind === "file" ? "file" : "junction");
    await workspace(startRun(id, "codex"));
    try {
      await assert.rejects(
        jobDocument(workspace, folder, ask, () => assert.fail("Unexpected copy")),
        /link/u,
      );
      await assert.rejects(workspace(toldAfterSite(folder, id)), /link/u);
    } finally {
      await unlink(source);
    }
  });
}

void test("Preview refuses empty and oversized text", async () => {
  const { workspace, folder, id, ask } = await saved("document-size");
  await workspace(startRun(id, "codex"));
  for (const value of ["", "a".repeat(20001)]) {
    await writeFile(join(folderOf(folder, id), "1.txt"), value);
    await assert.rejects(
      jobDocument(workspace, folder, ask, () => assert.fail("Unexpected copy")),
      /length/u,
    );
    await assert.rejects(workspace(toldAfterSite(folder, id)), /length/u);
  }
});
