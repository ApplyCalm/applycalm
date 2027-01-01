// Approve CV puts new files in place before it keeps the approval (cv-approval.ts). When the
// computer loses power between the two, the start puts back the files the person had, and removes
// each copy of the person's own file that no approval names.
import { lstatSync, readdirSync, renameSync } from "node:fs";
import { basename, join } from "node:path";
import { cvFileShown, isOwnCv, MADE_PDF, OWN_CV_FOLDER } from "@applycalm/core/approved-files";
import { removeFilesSync } from "@applycalm/core/private-file";
import { waitingTailoring } from "@applycalm/core/tailor";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { applicationPaths, approvalsOf, namesIn } from "./cv-approval.ts";

// The names `approvalFiles` gives a file it is still writing, and the one it sets aside.
const ID = String.raw`(?:\.(\d+))?\.[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.tmp(\.previous)?`;
const LEFT = new RegExp(String.raw`^(resume\.(?:pdf|docx|json))${ID}$`, "u");
// The person's own file has a folder of its own, where it may have any name.
const OWN = new RegExp(String.raw`^(.*\.(?:pdf|docx))(?:${ID})?$`, "su");

interface Left {
  readonly path: string;
  readonly file: string;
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

function settle(left: readonly Left[], approvals: readonly { file: string }[], waiting: boolean) {
  const approved = approvals.at(-1)?.file;
  const named =
    approved !== undefined && isOwnCv(approved)
      ? cvFileShown(approved).normalize("NFC")
      : undefined;
  return tryEach(
    left.map(({ path, file, number, previous, own }) => () => {
      // A copy on another disk may write the letters of the name in another way.
      const wanted = !own || basename(file).normalize("NFC") === named;
      if (path === file && wanted) return;
      // Backups from older builds have no number.
      const committed =
        number === undefined ? approved !== undefined && !waiting : number <= approvals.length;
      if (previous && wanted && !committed) renameSync(path, file);
      else removeFilesSync([path]);
    }),
  );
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
        const older = left.some((file) => file.previous && file.number === undefined);
        const waiting = older && (yield* waitingTailoring(id)) !== undefined;
        failed.push(...settle(left, yield* approvalsOf(id), waiting));
      });
      yield* settling.pipe(Effect.catch((error) => Effect.sync(() => void failed.push(error))));
    }
    return failed;
  });
