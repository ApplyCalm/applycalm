// Approve CV puts new files in place before it keeps the approval (cv-approval.ts). When the
// computer loses power between the two, the start puts back the files the person had, and removes
// each copy of the person's own file that no approval names.
import { lstatSync, readdirSync, renameSync } from "node:fs";
import { basename, join } from "node:path";
import { cvFileShown, isOwnCv, MADE_PDF, OWN_CV_FOLDER } from "@applycalm/core/approved-files";
import { removeFilesSync } from "@applycalm/core/private-file";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { applicationPaths, namesIn } from "./cv-approval.ts";

// The names `approvalFiles` gives a file it is still writing, and the one it sets aside.
const ID = String.raw`\.[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.tmp(\.previous)?`;
const LEFT = new RegExp(String.raw`^(resume\.(?:pdf|docx|json))${ID}$`, "u");
// The person's own file has a folder of its own, where it may have any name.
const OWN = new RegExp(String.raw`\.(?:pdf|docx)(?:${ID})?$`, "u");

interface Left {
  /** The file's path as the cut-off approval left it. */
  readonly path: string;
  /** Where it was before the approval set it aside. Undefined for a file not written in full. */
  readonly from: string | undefined;
}

function leftIn(at: string): Left[] {
  return readdirSync(at).flatMap((name) => {
    const [, file, previous] = LEFT.exec(name) ?? [];
    const path = join(at, name);
    if (file === undefined || !lstatSync(path).isFile()) return [];
    return [{ path, from: previous === undefined ? undefined : join(at, file) }];
  });
}

/** Each copy of the person's own file that an approval put in the folder `at`. */
const ownIn = (at: string): string[] =>
  namesIn(join(at, OWN_CV_FOLDER))
    .filter((name) => OWN.test(name))
    .map((name) => join(at, OWN_CV_FOLDER, name))
    .filter((path) => lstatSync(path).isFile());

/** The file the approval kept for application `id` names, or undefined without an approval. */
const approvedFile = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ file: string }>`
      SELECT json_extract(e.value, '$.file') AS file
      FROM agent_runs r JOIN json_each(r.events_json) e
      WHERE r.application_id = ${id} AND json_extract(e.value, '$.kind') = 'tailorApproved'
      ORDER BY r.id, e.key
    `;
    return rows.at(-1)?.file;
  });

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

/** Settles the application folder `at`, whose approval names `approved`, and gives what failed. */
function settle(left: readonly Left[], own: readonly string[], approved: string | undefined) {
  const named = approved !== undefined && isOwnCv(approved) ? cvFileShown(approved) : undefined;
  return tryEach([
    ...left.map(({ path, from }) => () => {
      if (approved !== undefined || from === undefined) removeFilesSync([path]);
      else renameSync(path, from);
    }),
    // A copy on another disk may write the letters of the name in another way.
    ...own
      .filter((path) => basename(path).normalize("NFC") !== named)
      .map((path) => () => removeFilesSync([path])),
  ]);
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
        const { left, own } = yield* Effect.try({
          try: () => {
            const whole = inside(join(at, MADE_PDF));
            return { left: whole ? leftIn(at) : [], own: whole ? ownIn(at) : [] };
          },
          catch: (error) => error,
        });
        if (left.length + own.length === 0) return;
        failed.push(...settle(left, own, yield* approvedFile(id)));
      });
      yield* settling.pipe(Effect.catch((error) => Effect.sync(() => void failed.push(error))));
    }
    return failed;
  });
