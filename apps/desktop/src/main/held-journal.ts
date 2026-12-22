// The notes of held forms the database would not take, in a small file beside it. A quit or a crash
// then loses no answer of a site, which could lead the person to apply twice (Next 354 and 355).
import {
  closeSync,
  existsSync,
  fsyncSync,
  openSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { HeldRecord, keepRecord } from "@applycalm/core/held-forms";
import { PRIVATE_FILE_MODE, removeFilesSync } from "@applycalm/core/private-file";
import { Schema } from "effect";
import { isMissing } from "./file-errors.ts";
import type { Workspace } from "./workspace.ts";

export const HELD_JOURNAL = "held-notes.json";

const parseList = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Array(Schema.Unknown)));
const parseRecord = Schema.decodeUnknownSync(HeldRecord);
const written = Schema.encodeSync(Schema.fromJsonString(Schema.Array(HeldRecord)));

export interface HeldJournal {
  /** Makes the file hold `records`, oldest first, before it returns. With none, the file goes. */
  readonly write: (records: readonly HeldRecord[]) => void;
  /** Gives the database what the file held as the app last ended. `failed` reports what it refuses. */
  readonly replay: (workspace: Workspace, failed: (error: unknown) => void) => Promise<void>;
}

/** The records in `file`. `unread` hears of each one that cannot be read, and of the whole file. */
function readRecords(file: string, unread: (error: unknown) => void): readonly HeldRecord[] {
  const attempt = <A>(read: () => A): readonly A[] => {
    try {
      return [read()];
    } catch (error) {
      if (!isMissing(error)) unread(error);
      return [];
    }
  };
  const list = attempt(() => parseList(readFileSync(file, "utf8"))).flat();
  return list.flatMap((record) => attempt(() => parseRecord(record)));
}

/** Gives `file` a name of its own beside it, so what the app could not read there stays. */
function setAside(folder: string, file: string, count = 1): void {
  const aside = join(folder, `held-notes-unread-${String(count)}.json`);
  if (existsSync(aside)) setAside(folder, file, count + 1);
  else if (existsSync(file)) renameSync(file, aside);
}

/** The journal of the workspace in `folder`. */
export function heldJournal(folder: string): HeldJournal {
  const file = join(folder, HELD_JOURNAL);
  // A record the database refused at the start stays in the file, ahead of the new ones.
  let refused: readonly HeldRecord[] = [];
  // Whether the file holds something the last start could not read, which no write may lose.
  let unread = false;
  const keepUnread = () => {
    if (unread) setAside(folder, file);
    unread = false;
  };
  const write = (records: readonly HeldRecord[]) => {
    const all = [...refused, ...records];
    if (all.length === 0) {
      keepUnread();
      return removeFilesSync([file]);
    }
    const fresh = `${file}.new`;
    const fd = openSync(fresh, "w", PRIVATE_FILE_MODE);
    try {
      writeFileSync(fd, written(all));
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    keepUnread();
    renameSync(fresh, file);
  };
  return {
    write,
    replay: async (workspace, failed) => {
      const records = readRecords(file, (error) => {
        unread = true;
        failed(error);
      });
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
