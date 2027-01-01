import assert from "node:assert/strict";
import fs, {
  chmodSync,
  linkSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication, type NewApplication } from "../src/applications.ts";
import { downloadName, keepCopy, keepDownload, noRoom, noteDownload } from "../src/downloads.ts";
import { endRun, runsOf, startRun } from "../src/runs.ts";
import { storageLayer } from "../src/storage.ts";
import { inFolder, run } from "./folder.ts";
import { keptMode } from "./kept-mode.ts";
import { atTime, iso, MINUTE } from "./test-store.ts";

// Made-up data only (AGENTS.md, rule 8).
const ORCHARD: NewApplication = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/orchard-lane/frontend",
  status: "in_progress",
};
const NOW = Date.UTC(2026, 11, 3, 10, 0);

/** A file a page downloaded, as the tab saved it while it came, outside the application. */
function staged(folder: string, name: string, text: string): string {
  mkdirSync(join(folder, "downloading"), { recursive: true });
  const file = join(folder, "downloading", name);
  writeFileSync(file, text);
  return file;
}

void test("a download is kept in the application's downloads folder under the page's name, as 0600", () =>
  inFolder(async (folder) => {
    const application = join(folder, "applications", "orchard-lane");
    const file = staged(folder, "0f3a", "%PDF-1.4 the job's benefits");
    chmodSync(file, 0o644);
    const previous = process.umask(0o022);
    try {
      assert.equal(await keepDownload(file, application, "benefits.pdf"), "benefits.pdf");
    } finally {
      process.umask(previous);
    }
    const kept = join(application, "downloads", "benefits.pdf");
    assert.equal(readFileSync(kept, "utf8"), "%PDF-1.4 the job's benefits");
    assert.equal(statSync(kept).mode & 0o777, keptMode(0o600));
    await assert.rejects(keepDownload(join(folder, "missing"), application, "failed.pdf"));
    assert.deepEqual(readdirSync(join(application, "downloads")), ["benefits.pdf"]);
  }));

void test("a download never takes the name of a file already there, whose bytes stay as they were", () =>
  inFolder(async (folder) => {
    const application = join(folder, "applications", "orchard-lane");
    const first = staged(folder, "0f3a", "%PDF-1.4 first");
    const second = staged(folder, "9c1d", "%PDF-1.4 second");
    const third = staged(folder, "77ab", "%PDF-1.4 third");
    assert.equal(await keepDownload(first, application, "cv.pdf"), "cv.pdf");
    assert.equal(await keepDownload(second, application, "cv.pdf"), "cv (1).pdf");
    assert.equal(await keepDownload(third, application, "cv.pdf"), "cv (2).pdf");
    const downloads = join(application, "downloads");
    assert.deepEqual(readdirSync(downloads).toSorted(), ["cv (1).pdf", "cv (2).pdf", "cv.pdf"]);
    assert.equal(readFileSync(join(downloads, "cv.pdf"), "utf8"), "%PDF-1.4 first");
    assert.equal(readFileSync(join(downloads, "cv (1).pdf"), "utf8"), "%PDF-1.4 second");
  }));

void test("a name that is too long, or is nearly all ending, is kept each time it comes", () =>
  inFolder(async (folder) => {
    for (const name of [`${"a".repeat(300)}.pdf`, `v1.${"b".repeat(251)}`, "文".repeat(120)]) {
      const first = await keepDownload(staged(folder, "one", "first"), folder, name);
      const second = await keepDownload(staged(folder, "two", "next"), folder, name);
      assert.notEqual(first, second);
      for (const file of [first, second]) assert.ok(Buffer.byteLength(file) <= 255, file);
      assert.equal(readFileSync(join(folder, "downloads", second), "utf8"), "next");
      if (name.endsWith(".pdf")) assert.match(second, / \(1\)\.pdf$/);
    }
  }));

void test("a name that is cut to that of a copy cut off is not taken for one", () =>
  inFolder(async (folder) => {
    // One letter with so many marks that the cut takes it whole.
    const name = `.downloading.parta${"\u0301".repeat(130)}`;
    const kept = await keepDownload(staged(folder, "one", "first"), folder, name);
    assert.equal(kept, downloadName(kept));
  }));

void test("a collision at the file name limit leaves room for the number and extension", () =>
  inFolder(async (folder) => {
    const name = `${"a".repeat(251)}.pdf`;
    const second = `${"a".repeat(247)} (1).pdf`;
    assert.equal(await keepDownload(staged(folder, "one", "first"), folder, name), name);
    assert.equal(await keepDownload(staged(folder, "two", "next"), folder, name), second);
    const into = join(folder, "downloads");
    assert.equal(readFileSync(join(into, name), "utf8"), "first");
    assert.equal(readFileSync(join(into, second), "utf8"), "next");
    const wide = `${"文".repeat(83)}.pdf`;
    writeFileSync(join(into, wide), "original");
    assert.equal(
      await keepCopy(staged(folder, "three", "copy"), into, wide),
      `${"文".repeat(82)} (1).pdf`,
    );
  }));

void test("a download is whole from the moment its name shows, and one kept twice has one name", () =>
  inFolder(async (folder) => {
    const application = join(folder, "applications", "orchard-lane");
    const file = staged(folder, "0f3a", "%PDF-1.4 whole");
    assert.equal(await keepDownload(file, application, "cv.pdf"), "cv.pdf");
    const kept = join(application, "downloads", "cv.pdf");
    // It is the file that came, not a copy a crash could cut off.
    assert.equal(statSync(kept).ino, statSync(file).ino);
    // The app ended before it removed the file it kept.
    assert.equal(await keepDownload(file, application, "cv.pdf"), "cv.pdf");
    assert.deepEqual(readdirSync(join(application, "downloads")), ["cv.pdf"]);
  }));

void test("where a disk has no links, a copy gets a free name once it is whole", () =>
  inFolder(async (folder) => {
    const into = join(folder, "applications", "orchard-lane", "downloads");
    mkdirSync(into, { recursive: true });
    writeFileSync(join(into, "benefits.pdf"), "the person's own");
    const file = staged(folder, "0f3a", "%PDF-1.4 the job's benefits");
    chmodSync(file, 0o644);
    // What a copy cut off by a crash left under the same name of its own.
    writeFileSync(join(into, ".downloading.part"), "%PDF");
    assert.equal(await keepCopy(file, into, "benefits.pdf"), "benefits (1).pdf");
    assert.deepEqual(readdirSync(into).toSorted(), ["benefits (1).pdf", "benefits.pdf"]);
    assert.equal(readFileSync(join(into, "benefits.pdf"), "utf8"), "the person's own");
    const kept = join(into, "benefits (1).pdf");
    assert.equal(readFileSync(kept, "utf8"), "%PDF-1.4 the job's benefits");
    assert.equal(statSync(kept).mode & 0o777, keptMode(0o600));
    await assert.rejects(keepCopy(join(folder, "missing"), into, "failed.pdf"));
    assert.deepEqual(readdirSync(into).toSorted(), ["benefits (1).pdf", "benefits.pdf"]);
  }));

void test("a copy never replaces a file another program saves as its name is chosen", () =>
  inFolder(async (folder) => {
    const into = join(folder, "applications", "orchard-lane", "downloads");
    mkdirSync(into, { recursive: true });
    const file = staged(folder, "0f3a", "%PDF-1.4 the job's benefits");
    const { lstatSync, openSync } = fs;
    const theirs = join(into, "benefits.pdf");
    let saved = false;
    const save = (at: unknown) => {
      if (at !== theirs || saved) return;
      saved = true;
      writeFileSync(theirs, "the person's own");
    };
    // The other program is the quicker one, whether the app looks at the name or opens it.
    fs.lstatSync = new Proxy(lstatSync, {
      apply: (look, self, args) => {
        const found: unknown = Reflect.apply(look, self, args);
        save(args[0]);
        return found;
      },
    });
    fs.openSync = (at, ...rest) => {
      save(at);
      return openSync(at, ...rest);
    };
    syncBuiltinESMExports();
    try {
      assert.equal(await keepCopy(file, into, "benefits.pdf"), "benefits (1).pdf");
    } finally {
      fs.lstatSync = lstatSync;
      fs.openSync = openSync;
      syncBuiltinESMExports();
    }
    assert.equal(readFileSync(theirs, "utf8"), "the person's own");
    const kept = join(into, "benefits (1).pdf");
    assert.equal(readFileSync(kept, "utf8"), "%PDF-1.4 the job's benefits");
    assert.deepEqual(readdirSync(into).toSorted(), ["benefits (1).pdf", "benefits.pdf"]);
  }));

void test("a copy that cannot take its name leaves no empty file there", () =>
  inFolder(async (folder) => {
    const into = join(folder, "applications", "orchard-lane", "downloads");
    mkdirSync(into, { recursive: true });
    const file = staged(folder, "0f3a", "%PDF-1.4 the job's benefits");
    const { renameSync } = fs;
    const refused = Object.assign(new Error("Refused"), { code: "EPERM" });
    fs.renameSync = () => {
      throw refused;
    };
    syncBuiltinESMExports();
    try {
      await assert.rejects(keepCopy(file, into, "benefits.pdf"), refused);
    } finally {
      fs.renameSync = renameSync;
      syncBuiltinESMExports();
    }
    assert.deepEqual(readdirSync(into), []);
  }));

void test("a file with a name outside the workspace keeps the mode it has there", () =>
  inFolder(async (folder) => {
    const outside = join(folder, "outside.pdf");
    writeFileSync(outside, "the person's own");
    chmodSync(outside, 0o644);
    const before = statSync(outside).mode;
    mkdirSync(join(folder, "downloading"));
    const file = join(folder, "downloading", "0f3a");
    linkSync(outside, file);
    await keepDownload(file, join(folder, "applications", "orchard-lane"), "benefits.pdf");
    assert.equal(statSync(outside).mode, before);
  }));

void test("a downloads folder whose files or bytes are taken, or a disk left too empty, has no room", () =>
  inFolder(async (folder) => {
    const application = join(folder, "applications", "orchard-lane");
    // 18 bytes, and 14 and 1 kept before it.
    const file = staged(folder, "0f3a", "%PDF-1.4 ten bytes");
    const room = { files: 2, bytes: 40, free: 0 };
    assert.equal(await noRoom(file, application, room), undefined);
    await keepDownload(staged(folder, "9c1d", "%PDF-1.4 first"), application, "a.pdf");
    assert.equal(await noRoom(file, application, room), undefined);
    assert.equal(await noRoom(file, application, { ...room, bytes: 31 }), "full");
    await keepDownload(staged(folder, "77ab", "x"), application, "b.pdf");
    assert.equal(await noRoom(file, application, room), "full");
    const roomier = { files: 3, bytes: 40 };
    assert.equal(await noRoom(file, application, { ...roomier, free: 0 }), undefined);
    assert.equal(
      await noRoom(file, application, { ...roomier, free: Number.MAX_SAFE_INTEGER }),
      "disk",
    );
    // The bytes the downloads still coming may yet take count against the disk too.
    assert.equal(
      await noRoom(file, application, { ...roomier, free: 0 }, Number.MAX_SAFE_INTEGER),
      "disk",
    );
  }));

void test("a copy a crash cut off takes no room, and goes before the next file is kept", () =>
  inFolder(async (folder) => {
    const application = join(folder, "applications", "orchard-lane");
    const into = join(application, "downloads");
    mkdirSync(into, { recursive: true });
    const cutOff = [".downloading.part", ".0f3a77ab-9c1d-4e2f-8a6b-5c4d3e2f1a0b.part"];
    for (const name of cutOff) writeFileSync(join(into, name), "%PDF-1.4 cut");
    writeFileSync(join(into, ".notes.part"), "own");
    const file = staged(folder, "0f3a", "%PDF-1.4 ten bytes");
    assert.equal(await noRoom(file, application, { files: 2, bytes: 21, free: 0 }), undefined);
    assert.deepEqual(readdirSync(into), [".notes.part"]);
    // A page's own file never gets such a name, so none of them is taken for a cut off copy.
    for (const name of cutOff) {
      const kept = await keepDownload(file, application, name);
      assert.equal(cutOff.includes(kept), false, kept);
    }
  }));

void test("a page's name for a file keeps only its last part, so the file stays in downloads", () => {
  assert.equal(downloadName("../../notes.pdf"), "notes.pdf");
  assert.equal(downloadName("..\\..\\notes.pdf"), "notes.pdf");
  assert.equal(downloadName("/etc/hosts"), "hosts");
  assert.equal(downloadName(".."), "download");
  assert.equal(downloadName("."), "download");
  assert.equal(downloadName(""), "download");
  assert.equal(downloadName("خطاب.pdf"), "خطاب.pdf");
});

void test("a download is noted on the application's last run, even one that has ended", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(ORCHARD));
    await atTime(folder, NOW, startRun(application, "codex"));
    const last = await atTime(folder, NOW + MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + MINUTE, endRun(last, "ended"));
    await atTime(
      folder,
      NOW + 2 * MINUTE,
      noteDownload(application, { file: "benefits.pdf", kept: true }),
    );
    await atTime(
      folder,
      NOW + 3 * MINUTE,
      noteDownload(application, { file: "handbook.pdf", kept: false }),
    );
    await atTime(
      folder,
      NOW + 4 * MINUTE,
      noteDownload(application, { file: "video.mp4", kept: false, why: "tooLarge" }),
    );
    const [first, second] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(first?.events, []);
    assert.deepEqual(second?.events, [
      { kind: "download", file: "benefits.pdf", kept: true, at: iso(NOW + 2 * MINUTE) },
      { kind: "download", file: "handbook.pdf", kept: false, at: iso(NOW + 3 * MINUTE) },
      {
        kind: "download",
        file: "video.mp4",
        kept: false,
        why: "tooLarge",
        at: iso(NOW + 4 * MINUTE),
      },
    ]);
  }));
