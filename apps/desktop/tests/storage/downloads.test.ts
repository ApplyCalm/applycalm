// What a page's downloads may take of the disk (ARCHITECTURE §4.5), with small limits, on a real
// workspace: the tab's part is played by calls such as Chromium's progress and end make.
import assert from "node:assert/strict";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { ComingDownload, DownloadPlace } from "@applycalm/browser-engine/tab";
import {
  addApplication,
  applicationFolder,
  type NewApplication,
  recordJob,
} from "@applycalm/core/applications";
import { deleteApplication } from "@applycalm/core/delete";
import { runsOf, startRun } from "@applycalm/core/runs";
import { type DownloadLimits, keepWhole, placeDownloads } from "../../src/main/downloads.ts";
import { createFileWriters } from "../../src/main/file-writers.ts";
import { allOver, type UnderWay } from "../../src/main/under-way.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";

const LIMITS: DownloadLimits = {
  fileBytes: 10,
  atOnce: 2,
  aLaunch: 10,
  room: { files: 10, bytes: 100, free: 0 },
};

// Made-up data only (AGENTS.md, rule 8).
const JOB = {
  company: "Orchard Lane",
  role: "Support Engineer",
  description: "A posting.",
  language: "en",
};
const APPLICATION: NewApplication = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/orchard-lane/support",
  status: "in_progress",
};

interface Noted {
  readonly file: string;
  readonly kept: boolean;
  readonly why: string | undefined;
}

/** A workspace with one application whose job is recorded, and its downloads' placement. */
async function setUp(limits: DownloadLimits) {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-downloads-")));
  const opened = openWorkspace(folder);
  let calls = 0;
  // Counts the work each placement starts, so a test sees at once that none was started.
  const workspace: Workspace = (effect) => {
    calls += 1;
    return opened(effect);
  };
  const add = async (): Promise<number> => {
    const id = await opened(addApplication(APPLICATION));
    await opened(recordJob(folder, id, JOB));
    await opened(startRun(id, "codex"));
    return id;
  };
  let application = await add();
  const writers = createFileWriters();
  let seen = 0;
  const waits: { readonly count: number; readonly resolve: () => void }[] = [];
  const changed = () => {
    seen += 1;
    for (const wait of waits) if (seen >= wait.count) wait.resolve();
  };
  const underWay: UnderWay = new Set();
  const tabUser = () => application;
  const options = { workspace, folder, tabUser, changed, limits, underWay, writers };
  const place = placeDownloads(options);
  const stopped: string[] = [];
  return {
    folder,
    application,
    opened,
    underWay,
    stopped,
    calls: () => calls,
    /** Deletes the application as the person's Delete does, and works on another from now on. */
    deleted: async (): Promise<void> => {
      const id = application;
      const aside = join(folder, "aside");
      await writers.erase(id, () => opened(deleteApplication(folder, id, aside)));
      rmSync(aside, { recursive: true });
    },
    another: async (): Promise<void> => {
      application = await add();
    },
    /** Places a download of `name` that declared `total` bytes, or none. */
    place: (name: string, total = 0): DownloadPlace | undefined => {
      const coming: ComingDownload = { name, tabId: 1, total, stop: () => stopped.push(name) };
      return place(coming);
    },
    /** The downloads noted on the run once `count` notes were written. */
    noted: async (count: number): Promise<Noted[]> => {
      if (seen < count) await new Promise<void>((resolve) => waits.push({ count, resolve }));
      const runs = await opened(runsOf(application));
      return runs
        .flatMap((run) => run.events)
        .flatMap((event) => (event.kind === "download" ? [event] : []))
        .map(({ file, kept, why }) => ({ file, kept, why }))
        .toSorted((one, other) => one.file.localeCompare(other.file));
    },
    close: () => rmSync(folder, { recursive: true, force: true }),
  };
}

/** The place, which the test expects there to be. */
function placed(place: DownloadPlace | undefined): DownloadPlace {
  if (place === undefined) throw new Error("The download was not placed");
  return place;
}

/** Writes `bytes` bytes where the download comes, as Chromium does, and ends it. */
function cameWhole(place: DownloadPlace, bytes: number): void {
  writeFileSync(place.path, "x".repeat(bytes));
  place.ended(true, bytes);
}

void test("a file that declares more than the limit is not placed, and the feed says it is too large", async () => {
  const run = await setUp(LIMITS);
  try {
    assert.equal(run.place("video.mp4", 11), undefined);
    assert.deepEqual(await run.noted(1), [{ file: "video.mp4", kept: false, why: "tooLarge" }]);
    assert.deepEqual(run.stopped, []);
  } finally {
    run.close();
  }
});

void test("a file that comes past the limit is stopped once, and one that came whole past it is not kept", async () => {
  const run = await setUp(LIMITS);
  try {
    const stream = placed(run.place("stream.bin"));
    stream.came(5);
    stream.came(11);
    stream.came(12);
    assert.deepEqual(run.stopped, ["stream.bin"]);
    writeFileSync(stream.path, "x".repeat(12));
    stream.ended(false, 12);
    // A file can come whole between two reports of its progress.
    const fast = placed(run.place("fast.bin"));
    cameWhole(fast, 11);
    const small = placed(run.place("small.pdf"));
    cameWhole(small, 10);
    assert.deepEqual(await run.noted(3), [
      { file: "fast.bin", kept: false, why: "tooLarge" },
      { file: "small.pdf", kept: true, why: undefined },
      { file: "stream.bin", kept: false, why: "tooLarge" },
    ]);
    assert.deepEqual(run.stopped, ["stream.bin"]);
    for (const { path } of [stream, fast, small]) assert.equal(existsSync(path), false);
  } finally {
    run.close();
  }
});

void test("a download past the number that may come at once stops the oldest, which the feed names", async () => {
  const run = await setUp(LIMITS);
  try {
    const one = placed(run.place("one.pdf"));
    const two = placed(run.place("two.pdf"));
    assert.deepEqual(run.stopped, []);
    const three = placed(run.place("three.pdf"));
    assert.deepEqual(run.stopped, ["one.pdf"]);
    // A stopped download no longer counts, though its end comes later, so the next stops the one
    // after it.
    const four = placed(run.place("four.pdf"));
    assert.deepEqual(run.stopped, ["one.pdf", "two.pdf"]);
    one.ended(false, 0);
    two.ended(false, 0);
    cameWhole(three, 3);
    cameWhole(four, 4);
    assert.deepEqual(await run.noted(4), [
      { file: "four.pdf", kept: true, why: undefined },
      { file: "one.pdf", kept: false, why: "displaced" },
      { file: "three.pdf", kept: true, why: undefined },
      { file: "two.pdf", kept: false, why: "displaced" },
    ]);
  } finally {
    run.close();
  }
});

void test("a download stopped for its size no longer counts among those that may come at once", async () => {
  const run = await setUp(LIMITS);
  try {
    placed(run.place("first.pdf"));
    const second = placed(run.place("second.pdf"));
    second.came(11);
    // Its end comes later, and the newer one stops none meanwhile.
    placed(run.place("third.pdf"));
    assert.deepEqual(run.stopped, ["second.pdf"]);
  } finally {
    run.close();
  }
});

void test("past the number an application may start, one line says so and the rest start nothing", async () => {
  const run = await setUp({ ...LIMITS, aLaunch: 1 });
  try {
    cameWhole(placed(run.place("first.pdf")), 3);
    const before = run.calls();
    assert.equal(run.place("second.pdf"), undefined);
    assert.equal(run.calls(), before + 1);
    assert.equal(run.place("third.pdf", 11), undefined);
    assert.equal(run.place("fourth.pdf"), undefined);
    assert.equal(run.calls(), before + 1);
    assert.deepEqual(await run.noted(2), [
      { file: "first.pdf", kept: true, why: undefined },
      { file: "second.pdf", kept: false, why: "tooMany" },
    ]);
    assert.deepEqual(run.stopped, []);
  } finally {
    run.close();
  }
});

void test("a download the application's downloads folder has no room for is not kept, and the feed says so", async () => {
  const run = await setUp({ ...LIMITS, room: { files: 1, bytes: 100, free: 0 } });
  try {
    cameWhole(placed(run.place("first.pdf")), 3);
    await run.noted(1);
    const second = placed(run.place("second.pdf"));
    cameWhole(second, 3);
    assert.deepEqual(await run.noted(2), [
      { file: "first.pdf", kept: true, why: undefined },
      { file: "second.pdf", kept: false, why: "full" },
    ]);
    assert.equal(existsSync(second.path), false);
  } finally {
    run.close();
  }
});

void test("downloads that end together are kept one at a time, so the folder's room holds", async () => {
  const run = await setUp({ ...LIMITS, room: { files: 1, bytes: 100, free: 0 } });
  try {
    const first = placed(run.place("first.pdf"));
    const second = placed(run.place("second.pdf"));
    cameWhole(first, 3);
    cameWhole(second, 3);
    assert.deepEqual(await run.noted(2), [
      { file: "first.pdf", kept: true, why: undefined },
      { file: "second.pdf", kept: false, why: "full" },
    ]);
    // Neither leaves a file or a folder where it waited.
    assert.deepEqual(readdirSync(join(run.folder, "downloading")), []);
  } finally {
    run.close();
  }
});

// Sizes far past any disk keep each answer the same, whatever the disk holds as the test runs.
const PETABYTE = 1e15;

void test("a download that could leave the disk under its free room as it comes is not placed", async () => {
  const room = { files: 10, bytes: 100, free: -2.5 * PETABYTE };
  const run = await setUp({ ...LIMITS, fileBytes: PETABYTE, atOnce: 3, room });
  try {
    const first = placed(run.place("first.bin"));
    placed(run.place("second.bin"));
    // Two still coming may yet take two petabytes, so a third would pass the room.
    assert.equal(run.place("third.bin"), undefined);
    // What has come of one no longer counts against the disk.
    first.came(0.9 * PETABYTE);
    placed(run.place("fourth.bin"));
    assert.deepEqual(await run.noted(1), [{ file: "third.bin", kept: false, why: "disk" }]);
    assert.deepEqual(run.stopped, []);
  } finally {
    run.close();
  }
});

void test("a download whose folder cannot be read is noted as not saved, and nothing is left", async () => {
  const run = await setUp(LIMITS);
  try {
    // A file where the application's downloads folder belongs.
    const [dir] = readdirSync(join(run.folder, "applications"));
    writeFileSync(join(run.folder, "applications", dir ?? "", "downloads"), "");
    const blocked = placed(run.place("blocked.pdf"));
    cameWhole(blocked, 3);
    assert.deepEqual(await run.noted(1), [{ file: "blocked.pdf", kept: false, why: undefined }]);
    assert.deepEqual(readdirSync(join(run.folder, "downloading")), []);
  } finally {
    run.close();
  }
});

void test("a quit waits until the files that came whole are kept", async () => {
  const run = await setUp(LIMITS);
  try {
    cameWhole(placed(run.place("one.pdf")), 3);
    cameWhole(placed(run.place("two.pdf")), 4);
    await allOver(run.underWay);
    assert.deepEqual(await run.noted(0), [
      { file: "one.pdf", kept: true, why: undefined },
      { file: "two.pdf", kept: true, why: undefined },
    ]);
  } finally {
    run.close();
  }
});

void test("a file that came whole before a crash is kept at the next start, and a half one is not", async () => {
  const run = await setUp(LIMITS);
  try {
    const half = placed(run.place("half.pdf"));
    writeFileSync(half.path, "xx");
    // The disk as a crash leaves it: the app ends in the turn the file came whole in.
    const whole = placed(run.place("عرض العمل.pdf"));
    writeFileSync(whole.path, "offer");
    whole.ended(true, 5);
    const crashed = mkdtempSync(join(tmpdir(), "applycalm-crashed-"));
    cpSync(join(run.folder, "downloading"), join(crashed, "downloading"), { recursive: true });
    // Finder leaves a file of its own in a folder the person looked at.
    for (const at of [".", String(run.application)])
      writeFileSync(join(crashed, "downloading", "whole", at, ".DS_Store"), "");
    await allOver(run.underWay);
    const failures: unknown[] = [];
    const failed = (error: unknown) => void failures.push(error);
    const workspace = openWorkspace(crashed);
    assert.equal(await workspace(addApplication(APPLICATION)), run.application);
    await workspace(recordJob(crashed, run.application, JOB));
    await workspace(startRun(run.application, "codex"));
    await keepWhole({ workspace, folder: crashed }, failed);
    assert.deepEqual(failures, []);
    const [only] = await workspace(runsOf(run.application));
    assert.deepEqual(
      only?.events.map((event) => (event.kind === "download" ? event.file : event.kind)),
      ["عرض العمل.pdf"],
    );
    const dir = await workspace(applicationFolder(run.application));
    assert.ok(dir !== null, "the application has no folder");
    const kept = join(crashed, dir, "downloads", "عرض العمل.pdf");
    assert.equal(readFileSync(kept, "utf8"), "offer");
    // Kept once: the next start finds nothing to keep.
    await keepWhole({ workspace, folder: crashed }, failed);
    assert.deepEqual(readdirSync(join(crashed, dir, "downloads")), ["عرض العمل.pdf"]);
    rmSync(crashed, { recursive: true, force: true });
  } finally {
    run.close();
  }
});

void test("a delete stops a download on its way, and one that ends after it leaves nothing", async () => {
  const run = await setUp(LIMITS);
  try {
    const coming = placed(run.place("offer.pdf"));
    const whole = placed(run.place("terms.pdf"));
    cameWhole(whole, 3);
    await run.deleted();
    assert.deepEqual(run.stopped, ["offer.pdf"]);
    assert.equal(run.place("later.pdf"), undefined);
    cameWhole(coming, 3);
    await run.another();
    // Files are kept in turn, so once this one is noted the late one before it was dropped.
    cameWhole(placed(run.place("next.pdf")), 3);
    const noted = await run.noted(1);
    assert.deepEqual(
      noted.map(({ file }) => file),
      ["next.pdf"],
    );
    assert.deepEqual([existsSync(coming.path), existsSync(whole.path)], [false, false]);
    assert.equal(readdirSync(join(run.folder, "applications")).length, 1);
  } finally {
    run.close();
  }
});

void test("a file that came whole for an application deleted since is not kept, and no error says so", async () => {
  const run = await setUp(LIMITS);
  try {
    const own = join(run.folder, "downloading", "whole", String(run.application), "file");
    mkdirSync(own, { recursive: true });
    writeFileSync(join(own, "offer.pdf"), "offer");
    await run.deleted();
    await keepWhole({ workspace: run.opened, folder: run.folder }, assert.ifError);
    assert.deepEqual(readdirSync(join(run.folder, "applications")), []);
  } finally {
    run.close();
  }
});

void test("a link among the files that came whole is not followed, so nothing outside is kept or deleted", async () => {
  const run = await setUp(LIMITS);
  const outside = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-outside-")));
  try {
    const theirs = join(outside, "notes.txt");
    writeFileSync(theirs, "A file of the person's.");
    const whole = join(run.folder, "downloading", "whole");
    const own = join(whole, String(run.application));
    mkdirSync(join(own, "file"), { recursive: true });
    symlinkSync(theirs, join(own, "file", "notes.txt"));
    symlinkSync(outside, join(own, "folder"));
    mkdirSync(join(outside, "nested"));
    writeFileSync(join(outside, "nested", "deep.txt"), "Another.");
    symlinkSync(outside, join(whole, String(run.application + 1)));
    const failures: unknown[] = [];
    const keeping = { workspace: run.opened, folder: run.folder };
    const failed = (error: unknown) => void failures.push(error);
    await keepWhole(keeping, failed);
    rmSync(join(run.folder, "downloading"), { recursive: true });
    // The whole folder a link: its files lie elsewhere too.
    mkdirSync(join(run.folder, "downloading"));
    mkdirSync(join(outside, String(run.application), "own"), { recursive: true });
    const deep = join(outside, String(run.application), "own", "deep.txt");
    writeFileSync(deep, "A third.");
    symlinkSync(outside, whole);
    await keepWhole(keeping, failed);
    assert.deepEqual(failures, []);
    for (const file of [theirs, join(outside, "nested", "deep.txt"), deep])
      assert.ok(existsSync(file), file);
    assert.deepEqual(await run.noted(0), []);
  } finally {
    run.close();
    rmSync(outside, { recursive: true, force: true });
  }
});
