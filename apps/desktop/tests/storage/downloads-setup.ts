// The real workspace the tests of a page's downloads work on, with small limits. The tab's part is
// played by calls such as Chromium's progress and end make.
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ComingDownload, DownloadPlace } from "@applycalm/browser-engine/downloads";
import { addApplication, type NewApplication, recordJob } from "@applycalm/core/applications";
import { deleteApplication } from "@applycalm/core/delete";
import { runsOf, startRun } from "@applycalm/core/runs";
import { type DownloadLimits, placeDownloads } from "../../src/main/downloads.ts";
import { createFileWriters, type FileWriters } from "../../src/main/file-writers.ts";
import type { UnderWay } from "../../src/main/under-way.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { removeFolder } from "../temp-folder.ts";

export const LIMITS: DownloadLimits = {
  fileBytes: 10,
  atOnce: 2,
  aLaunch: 10,
  room: { files: 10, bytes: 100, free: 0 },
};

// Made-up data only (AGENTS.md, rule 8).
export const JOB = {
  company: "Orchard Lane",
  role: "Support Engineer",
  description: "A posting.",
  language: "en",
};
export const APPLICATION: NewApplication = {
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

function deleteThatFails(writers: FileWriters, application: number) {
  const { promise, reject } = Promise.withResolvers<void>();
  const refused = new Error("The disk refused.");
  const over = assert.rejects(
    writers.erase(application, () => promise),
    refused,
  );
  return { fails: () => reject(refused), over };
}

/** Counts the notes written, so a test waits until there are as many as it expects. */
function countNotes() {
  let seen = 0;
  const waits: { readonly count: number; readonly resolve: () => void }[] = [];
  const changed = () => {
    seen += 1;
    for (const wait of waits) if (seen >= wait.count) wait.resolve();
  };
  const reaches = async (count: number): Promise<void> => {
    if (seen < count) await new Promise<void>((resolve) => waits.push({ count, resolve }));
  };
  return { changed, reaches };
}

/** A workspace with one application whose job is recorded, and its downloads' placement. */
export async function setUp(limits: DownloadLimits) {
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
  const { changed, reaches } = countNotes();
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
    /** A delete of the application that goes on until `fails`, and then leaves it as it was. */
    deleting: () => deleteThatFails(writers, application),
    another: async (): Promise<void> => {
      application = await add();
    },
    /** A round trip to the workspace, which work of a download asked before it goes ahead of. */
    settled: () => opened(runsOf(application)),
    /** Places a download of `name` that declared `total` bytes, or none. */
    place: (name: string, total = 0): DownloadPlace | undefined => {
      const coming: ComingDownload = { name, tabId: 1, total, stop: () => stopped.push(name) };
      return place(coming);
    },
    /** The downloads noted on the run once `count` notes were written. */
    noted: async (count: number): Promise<Noted[]> => {
      await reaches(count);
      const runs = await opened(runsOf(application));
      return runs
        .flatMap((run) => run.events)
        .flatMap((event) => (event.kind === "download" ? [event] : []))
        .map(({ file, kept, why }) => ({ file, kept, why }))
        .toSorted((one, other) => one.file.localeCompare(other.file));
    },
    close: () => removeFolder(folder),
  };
}

/** The place, which the test expects there to be. */
export function placed(place: DownloadPlace | undefined): DownloadPlace {
  if (place === undefined) throw new Error("The download was not placed");
  return place;
}

/** Writes `bytes` bytes where the download comes, as Chromium does, and ends it. */
export function cameWhole(place: DownloadPlace, bytes: number): void {
  writeFileSync(place.path, "x".repeat(bytes));
  place.ended(true, bytes);
}
