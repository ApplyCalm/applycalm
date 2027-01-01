import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { mkdir, readdir, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { bringBack } from "@applycalm/core/bring-back";
import { forkApplication } from "@applycalm/core/forks";
import { waitingTailoring } from "@applycalm/core/tailor";
import { saveApproval, toApprove } from "../../src/main/cv-approval.ts";
import { recoverApprovals } from "../../src/main/cv-recover.ts";
import { folderOf } from "../../src/main/cv-saved.ts";
import { shared, waiting } from "./approval-setup.ts";
import { testFolder } from "./folder.ts";

const killed = fileURLToPath(new URL("./approval-killed.ts", import.meta.url));
const FILES = ["resume.docx", "resume.json", "resume.pdf"];
const UUID = "0b4c9a52-5d0f-4a51-9d9e-0f5b7f0a7a11";

/** An application with older CV files, whose approval lost power at `step`. */
async function cutOff(step: string) {
  const made = await waiting("ar");
  const at = await made.workspace(folderOf(made.folder, made.application));
  for (const name of FILES) await writeFile(join(at, name), `previous ${name}`);
  interrupt(made, step);
  return { ...made, at };
}

function interrupt(made: Awaited<ReturnType<typeof waiting>>, step: string) {
  const { signal } = spawnSync(
    process.execPath,
    [killed, made.folder, String(made.application), step],
    { stdio: "inherit" },
  );
  assert.equal(signal, "SIGKILL");
}

for (const own of [undefined, { name: "Maps.pdf", bytes: Buffer.from("original PDF") }]) {
  void test(`an interrupted replacement restores ${own?.name ?? "resume.pdf"} and its card`, async () => {
    const made = await waiting("ar");
    const { folder, workspace, application, messages } = made;
    const at = await workspace(folderOf(folder, application));
    const review = await workspace(toApprove(application, [], messages));
    const first = own ? { ...review, own } : review;
    await workspace(saveApproval(folder, messages, first, Buffer.from("first PDF")));
    const original = await texts(at);
    const fork = await workspace(forkApplication(folder, application));
    await workspace(bringBack(fork));
    await made.exclude(workspace);
    interrupt(made, "before the approval");
    assert.deepEqual(await workspace(recoverApprovals(folder)), []);
    if (own) assert.deepEqual(await readFile(join(at, "original", own.name)), own.bytes);
    assert.equal(await readFile(join(at, "resume.pdf"), "utf8"), "first PDF");
    assert.deepEqual(await texts(at), original);
    assert.ok(await workspace(waitingTailoring(application)));
    interrupt(made, "after the approval");
    assert.deepEqual(await workspace(recoverApprovals(folder)), []);
    assert.equal(await readFile(join(at, "resume.pdf"), "utf8"), "new PDF");
    if (own) assert.deepEqual(await readdir(join(at, "original")), []);
  });
}

const texts = async (at: string) =>
  Promise.all(FILES.map(async (name) => readFile(join(at, name), "utf8")));

void test("the approved file comes back where the new one has its name in other letters", async () => {
  const { folder, workspace, application, messages } = await waiting();
  const at = await workspace(folderOf(folder, application));
  const review = await workspace(toApprove(application, [], messages));
  const own = { name: "Maps.pdf", bytes: Buffer.from("original PDF") };
  await workspace(saveApproval(folder, messages, { ...review, own }, Buffer.from("first PDF")));
  // A Mac and Windows take the two names for one file.
  const dir = join(at, "original");
  await rename(join(dir, own.name), join(dir, `${own.name}.2.${UUID}.tmp.previous`));
  await writeFile(join(dir, "maps.pdf"), "a PDF nobody approved");
  assert.deepEqual(await workspace(recoverApprovals(folder)), []);
  assert.deepEqual(await readdir(dir), [own.name]);
  assert.deepEqual(await readFile(join(dir, own.name)), own.bytes);
});

/** An approved CV with a Word copy, and the record of one in English, which makes none. */
async function withWordCopy() {
  const made = await waiting("ar");
  const { folder, workspace, application, messages } = made;
  const at = await workspace(folderOf(folder, application));
  const review = await workspace(toApprove(application, [], messages));
  await workspace(saveApproval(folder, messages, review, Buffer.from("first PDF")));
  const record = await readFile(join(at, "resume.json"), "utf8");
  const other = record.replace('"language": "ar"', '"language": "en"');
  assert.notEqual(other, record);
  return { ...made, at, other };
}

void test("the Word copy stays where the record of its CV cannot come back", async (t) => {
  const { folder, workspace, at, other } = await withWordCopy();
  const words = await readFile(join(at, "resume.docx"));
  const aside = (name: string) => join(at, `${name}.2.${UUID}.tmp.previous`);
  for (const name of FILES) await rename(join(at, name), aside(name));
  await writeFile(join(at, "resume.pdf"), "not approved");
  await writeFile(join(at, "resume.json"), other);
  const { renameSync } = fs;
  t.after(() => {
    fs.renameSync = renameSync;
    syncBuiltinESMExports();
  });
  fs.renameSync = (from, to) => {
    if (String(to).endsWith("resume.json")) throw new Error("Another program holds the file.");
    renameSync(from, to);
  };
  syncBuiltinESMExports();
  assert.equal((await workspace(recoverApprovals(folder))).length, 1);
  assert.deepEqual(await readFile(join(at, "resume.docx")), words);
});

// Windows keeps no pipe in a folder.
const NO_FILE = process.platform === "win32" ? ["link"] : ["link", "pipe"];
for (const what of NO_FILE)
  void test(`a ${what} in place of the record is not read, and the Word copy stays`, async () => {
    const { folder, workspace, at, other } = await withWordCopy();
    const record = join(at, "resume.json");
    await rm(record);
    if (what === "link") {
      const elsewhere = join(testFolder("record"), "resume.json");
      await writeFile(elsewhere, other);
      await symlink(elsewhere, record);
    } else assert.equal(spawnSync("mkfifo", [record]).status, 0);
    await rename(join(at, "resume.pdf"), join(at, `resume.pdf.2.${UUID}.tmp.previous`));
    assert.equal((await workspace(recoverApprovals(folder))).length, 1);
    assert.ok((await readdir(at)).includes("resume.docx"));
  });

void test("a Word copy that only the cut-off approval made goes", async () => {
  const { folder, workspace, application, messages } = await waiting();
  const at = await workspace(folderOf(folder, application));
  const review = await workspace(toApprove(application, [], messages));
  await workspace(saveApproval(folder, messages, review, Buffer.from("first PDF")));
  const kept = ["job.md", "resume.json", "resume.pdf"];
  assert.deepEqual((await readdir(at)).toSorted(), kept);
  const record = await readFile(join(at, "resume.json"), "utf8");
  // The next CV was Arabic, whose Word copy took its place before the record did.
  await rename(join(at, "resume.pdf"), join(at, `resume.pdf.2.${UUID}.tmp.previous`));
  for (const name of ["resume.pdf", "resume.docx"]) await writeFile(join(at, name), "not approved");
  assert.deepEqual(await workspace(recoverApprovals(folder)), []);
  assert.deepEqual((await readdir(at)).toSorted(), kept);
  assert.equal(await readFile(join(at, "resume.pdf"), "utf8"), "first PDF");
  assert.equal(await readFile(join(at, "resume.json"), "utf8"), record);
});

for (const step of ["between files", "before the approval"]) {
  void test(`power lost ${step} brings back the files the person had`, async () => {
    const { folder, workspace, application, messages, at } = await cutOff(step);
    assert.ok((await readdir(at)).some((name) => name.endsWith(".previous")));
    assert.deepEqual(await workspace(recoverApprovals(folder)), []);
    assert.deepEqual(
      await texts(at),
      FILES.map((name) => `previous ${name}`),
    );
    assert.deepEqual((await readdir(at)).toSorted(), ["job.md", ...FILES]);
    assert.ok(await workspace(waitingTailoring(application)));
    const approval = await workspace(toApprove(application, [], messages));
    await workspace(saveApproval(folder, messages, approval, Buffer.from("next PDF")));
    assert.equal(await readFile(join(at, "resume.pdf"), "utf8"), "next PDF");
  });
}

void test("power lost after the approval keeps the approved files and clears the old ones", async () => {
  const { folder, workspace, application, at } = await cutOff("after the approval");
  assert.ok((await readdir(at)).some((name) => name.endsWith(".previous")));
  assert.deepEqual(await workspace(recoverApprovals(folder)), []);
  assert.deepEqual((await readdir(at)).toSorted(), ["job.md", ...FILES]);
  assert.equal(await readFile(join(at, "resume.pdf"), "utf8"), "new PDF");
  assert.ok((await readFile(join(at, "resume.json"), "utf8")).includes(shared));
  assert.equal(await workspace(waitingTailoring(application)), undefined);
});

void test("a start with nothing cut off leaves every file as it is", async () => {
  const { folder, workspace, application } = await waiting();
  const at = await workspace(folderOf(folder, application));
  await writeFile(join(at, "resume.pdf"), "a PDF");
  await writeFile(join(at, "resume.pdf.notes.tmp"), "a person's own file");
  assert.deepEqual(await workspace(recoverApprovals(folder)), []);
  assert.deepEqual((await readdir(at)).toSorted(), [
    "job.md",
    "resume.pdf",
    "resume.pdf.notes.tmp",
  ]);
});

void test("an application folder that is gone or a link is left alone", async () => {
  const { folder, workspace, application } = await waiting();
  const at = await workspace(folderOf(folder, application));
  const left = "resume.pdf.0b4c9a52-5d0f-4a51-9d9e-0f5b7f0a7a11.tmp.previous";
  const elsewhere = testFolder("linked");
  await writeFile(join(elsewhere, left), "another folder's file");
  await rename(at, join(folder, "original"));
  assert.deepEqual(await workspace(recoverApprovals(folder)), []);
  await symlink(elsewhere, at, "junction");
  assert.deepEqual(await workspace(recoverApprovals(folder)), []);
  assert.deepEqual(await readdir(elsewhere), [left]);
});

void test("a file that cannot come back is reported and stays beside the others", async () => {
  const { folder, workspace, application } = await waiting();
  const at = await workspace(folderOf(folder, application));
  const uuid = "0b4c9a52-5d0f-4a51-9d9e-0f5b7f0a7a11";
  await writeFile(join(at, `resume.pdf.${uuid}.tmp.previous`), "previous PDF");
  await mkdir(join(at, "resume.pdf"));
  await writeFile(join(at, `resume.json.${uuid}.tmp.previous`), "previous record");
  assert.equal((await workspace(recoverApprovals(folder))).length, 1);
  assert.equal(await readFile(join(at, "resume.json"), "utf8"), "previous record");
  assert.equal(await readFile(join(at, `resume.pdf.${uuid}.tmp.previous`), "utf8"), "previous PDF");
});

void test("an application folder that cannot be read is reported and stops no start", async () => {
  const { folder, workspace, application } = await waiting();
  const at = await workspace(folderOf(folder, application));
  await rename(at, join(folder, "original"));
  await writeFile(at, "a file in place of the folder");
  assert.equal((await workspace(recoverApprovals(folder))).length, 1);
});
