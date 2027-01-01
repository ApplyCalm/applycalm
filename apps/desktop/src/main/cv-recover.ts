// Approve CV puts new files in place before it keeps the approval (cv-approval.ts). When the
// computer loses power between the two, the start puts back the files the person had, and removes
// each copy of the person's own file that no approval names.
import {
  closeSync,
  fstatSync,
  lstatSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
} from "node:fs";
import { basename, join } from "node:path";
import {
  cvFileShown,
  isOwnCv,
  MADE_DOCX,
  MADE_PDF,
  OWN_CV_FOLDER,
} from "@applycalm/core/approved-files";
import { removeFilesSync } from "@applycalm/core/private-file";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { applicationPaths, approvalsOf, makesWord, namesIn, sameFile } from "./cv-approval.ts";
import { parseSaved, SAVED } from "./cv-saved.ts";
import { OWN_FILE } from "./word-copy.ts";

// The names `approvalFiles` gives a file it is still writing, and the one it sets aside.
const ID = String.raw`(?:\.(\d+))?\.[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.tmp(\.previous)?`;
const LEFT = new RegExp(String.raw`^(resume\.(?:pdf|docx|json))${ID}$`, "u");
// The person's own file has a folder of its own, where it may have any name.
const OWN = new RegExp(String.raw`^(.*\.(?:pdf|docx))(?:${ID})?$`, "su");

interface Left {
  readonly path: string;
  /** The name it has in place, which is `path` for a file that is there. */
  readonly file: string;
  /** Which approval of the application left it. A build before 2027 gave none. */
  readonly number: number | undefined;
  readonly previous: boolean;
  readonly own: boolean;
}

function leftIn(at: string, own = false): Left[] {
  const dir = own ? join(at, OWN_CV_FOLDER) : at;
  const names = own ? namesIn(dir) : readdirSync(dir);
  return names.flatMap((name) => {
    const [, file, number, previous] = (own ? OWN : LEFT).exec(name) ?? [];
    const path = join(dir, name);
    if (file === undefined || !lstatSync(path).isFile()) return [];
    return [
      {
        path,
        file: join(dir, file),
        number: number === undefined ? undefined : Number(number),
        previous: previous !== undefined,
        own,
      },
    ];
  });
}

/** Tries every step, so a file that cannot move leaves no other behind, and gives what failed. */
function tryEach(steps: readonly (() => void)[]): unknown[] {
  return steps.flatMap((step) => {
    try {
      step();
      return [];
    } catch (error) {
      return [error];
    }
  });
}

/** The text of the file at `path`, and of no link or pipe there, which would hold up the start. */
function ownText(path: string): string {
  const fd = openSync(path, OWN_FILE);
  try {
    const opened = fstatSync(fd, { bigint: true });
    // Windows opens what a link leads to, and then another file stands at `path`.
    if (!opened.isFile() || !sameFile(path, opened))
      throw new Error(`${basename(path)} is no file of its own.`);
    return readFileSync(fd, "utf8");
  } finally {
    closeSync(fd);
  }
}

/**
 * Removes a Word copy that the approval kept last did not make, as its record says. The one cut off
 * can have been the first to make it, and then it set nothing aside.
 */
function dropWord(at: string, approved: string): void {
  const { printed } = parseSaved(ownText(join(at, SAVED)));
  if (!makesWord(printed.language, isOwnCv(approved))) removeFilesSync([join(at, MADE_DOCX)]);
}

/** Settles what `left` holds of the folder `at`, and gives what failed. */
function settle(at: string, left: readonly Left[], approvals: readonly { file: string }[]) {
  const approved = approvals.at(-1)?.file;
  const named =
    approved !== undefined && isOwnCv(approved)
      ? cvFileShown(approved).normalize("NFC")
      : undefined;
  // A copy on another disk may write the letters of the name in another way.
  const isWanted = ({ own, file }: Left) => !own || basename(file).normalize("NFC") === named;
  const isCutOff = ({ number }: Left) =>
    number === undefined ? approved === undefined : number > approvals.length;
  const back = left.filter((one) => one.previous && isWanted(one) && isCutOff(one));
  const stays = left.filter((one) => one.path === one.file && isWanted(one));
  const goes = left.filter((one) => !back.includes(one) && !stays.includes(one));
  // First, as a Mac and Windows take "maps.pdf" for "Maps.pdf", which then comes back.
  const kept = tryEach(goes.map((one) => () => removeFilesSync([one.path])));
  const away = tryEach(back.map((one) => () => renameSync(one.path, one.file)));
  // With one still away, the record that is there can be that of the CV nobody approved.
  const isBack = back.length > 0 && away.length === 0;
  const word = approved !== undefined && isBack ? tryEach([() => dropWord(at, approved)]) : [];
  return [...kept, ...away, ...word];
}

/**
 * Settles what an approval cut off by a lost power left in any application's folder in `folder`:
 * with the approval kept, the old files go, and without it they come back. A copy of the person's
 * own file goes unless the approval names it, since the agent may attach what the folder holds. It
 * answers with each failure, for the caller to report, since the rest of the app works without it.
 */
export const recoverApprovals = (folder: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ id: number; dir: string }>`
      SELECT id, workspace_dir AS dir FROM applications WHERE workspace_dir IS NOT NULL
    `;
    const inside = applicationPaths(folder);
    const failed: unknown[] = [];
    for (const { id, dir } of rows) {
      const at = join(folder, dir);
      const settling = Effect.gen(function* () {
        const left = yield* Effect.try({
          try: () => {
            const whole = inside(join(at, MADE_PDF));
            return whole ? [...leftIn(at), ...leftIn(at, true)] : [];
          },
          catch: (error) => error,
        });
        if (left.length === 0) return;
        failed.push(...settle(at, left, yield* approvalsOf(id)));
      });
      yield* settling.pipe(Effect.catch((error) => Effect.sync(() => void failed.push(error))));
    }
    return failed;
  });
