// Approve CV puts new files in place before it keeps the approval (cv-approval.ts). When the
// computer loses power between the two, the start puts back the files the person had.
import { lstatSync, readdirSync, renameSync } from "node:fs";
import { join } from "node:path";
import { OWN_CV_FOLDER } from "@applycalm/core/approved-files";
import { removeFilesSync } from "@applycalm/core/private-file";
import { runsOf } from "@applycalm/core/runs";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { applicationPaths } from "./cv-approval.ts";

// The names `approvalFiles` gives a file it is still writing, and the one it sets aside. The person's
// own file has a folder of its own, where it may have any name.
const ID = String.raw`\.[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.tmp(\.previous)?$`;
const LEFT = new RegExp(String.raw`^(resume\.(?:pdf|docx|json))${ID}`, "u");
const LEFT_OWN = new RegExp(String.raw`^(.+\.(?:pdf|docx))${ID}`, "u");

interface Left {
  /** The file's path as the cut-off approval left it. */
  readonly path: string;
  /** Where it was before the approval set it aside. Undefined for a file not written in full. */
  readonly from: string | undefined;
}

function leftIn(at: string, inside: (file: string) => boolean, named: RegExp): Left[] {
  if (!inside(join(at, "resume.pdf"))) return [];
  return readdirSync(at).flatMap((name) => {
    const [, file, previous] = named.exec(name) ?? [];
    const path = join(at, name);
    if (file === undefined || !lstatSync(path).isFile()) return [];
    return [{ path, from: previous === undefined ? undefined : join(at, file) }];
  });
}

/** Whether the database kept the approval whose files these are. */
const approved = (application: number) =>
  Effect.map(runsOf(application), (runs) =>
    runs.some((run) => run.events.some((event) => event.kind === "tailorApproved")),
  );

/** Tries every file, so one that cannot move leaves no other behind, and gives what failed. */
function settle(left: readonly Left[], kept: boolean): unknown[] {
  return left.flatMap(({ path, from }) => {
    try {
      if (kept || from === undefined) removeFilesSync([path]);
      else renameSync(path, from);
      return [];
    } catch (error) {
      return [error];
    }
  });
}

/**
 * Settles what an approval cut off by a lost power left in any application's folder in `folder`:
 * with the approval kept, the old files go, and without it they come back. It answers with each
 * failure, for the caller to report, since the rest of the app works without that file.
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
      const left = yield* Effect.try({
        try: () => [
          ...leftIn(at, inside, LEFT),
          ...leftIn(join(at, OWN_CV_FOLDER), inside, LEFT_OWN),
        ],
        catch: (error) => error,
      }).pipe(Effect.catch((error) => Effect.sync(() => void failed.push(error))));
      if (left) failed.push(...settle(left, left.length > 0 && (yield* approved(id))));
    }
    return failed;
  });
