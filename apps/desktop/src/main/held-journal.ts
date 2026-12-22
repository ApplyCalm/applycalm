// The notes of held forms the database would not take, in a small file beside it. A quit or a crash
// then loses no answer of a site, which could lead the person to apply twice (Next 354 and 355).
import { closeSync, fsyncSync, openSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HeldRecord, keepRecord } from "@applycalm/core/held-forms";
import { PRIVATE_FILE_MODE, removeFilesSync } from "@applycalm/core/private-file";
import { Schema } from "effect";
import { isMissing } from "./file-errors.ts";
import type { Workspace } from "./workspace.ts";

export const HELD_JOURNAL = "held-notes.json";

const Records = Schema.fromJsonString(Schema.Array(HeldRecord));
const parse = Schema.decodeUnknownSync(Records);
const written = Schema.encodeSync(Records);

export interface HeldJournal {
  /** Makes the file hold `records`, oldest first, before it returns. With none, the file goes. */
  readonly write: (records: readonly HeldRecord[]) => void;
  /** Gives the database what the file held as the app last ended. `failed` reports what it refuses. */
  readonly replay: (workspace: Workspace, failed: (error: unknown) => void) => Promise<void>;
}

function readRecords(file: string): readonly HeldRecord[] {
  try {
    return parse(readFileSync(file, "utf8"));
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
}

/** The journal of the workspace in `folder`. */
export function heldJournal(folder: string): HeldJournal {
  const file = join(folder, HELD_JOURNAL);
  // A record the database refused at the start stays in the file, ahead of the new ones.
  let refused: readonly HeldRecord[] = [];
  const write = (records: readonly HeldRecord[]) => {
    const all = [...refused, ...records];
    if (all.length === 0) return removeFilesSync([file]);
    const fresh = `${file}.new`;
    const fd = openSync(fresh, "w", PRIVATE_FILE_MODE);
    try {
      writeFileSync(fd, written(all));
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(fresh, file);
  };
  return {
    write,
    replay: async (workspace, failed) => {
      let records: readonly HeldRecord[];
      try {
        records = readRecords(file);
      } catch (error) {
        return failed(error);
      }
      if (records.length === 0) return;
      const left: HeldRecord[] = [];
      for (const record of records) {
        try {
          await workspace(keepRecord(record));
        } catch (error) {
          left.push(record);
          failed(error);
        }
      }
      refused = left;
      // With every record refused, the file holds what it should, and a full disk takes no new one.
      if (left.length === records.length) return;
      try {
        write([]);
      } catch (error) {
        failed(error);
      }
    },
  };
}
