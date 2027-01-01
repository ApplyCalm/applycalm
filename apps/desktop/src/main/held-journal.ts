// The notes of held forms the database would not take, in a small file beside it. A quit or a crash
// then loses no answer of a site, which could lead the person to apply twice (Next 354 and 355).
import {
  closeSync,
  fsyncSync,
  lstatSync,
  openSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { type WaitingForm, waitingForms } from "@applycalm/core/closed-pages";
import { HeldRecord, keepRecord } from "@applycalm/core/held-forms";
import { PRIVATE_FILE_MODE, removeFilesSync } from "@applycalm/core/private-file";
import { Schema } from "effect";
import { isMissing } from "./file-errors.ts";
import type { Workspace } from "./workspace.ts";

export const HELD_JOURNAL = "held-notes.json";

const parseList = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Array(Schema.Unknown)));
const parseIds = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Array(Schema.String)));
const parseRecord = Schema.decodeUnknownSync(HeldRecord);
const written = Schema.encodeSync(Schema.fromJsonString(Schema.Array(HeldRecord)));

export interface HeldJournal {
  /** Makes the file hold `records`, oldest first, before it returns. With none, the file goes. */
  readonly write: (records: readonly HeldRecord[]) => void;
  /**
   * Gives the database what the file held as the app last ended, and answers with the forms that wait
   * by their notes and were surely not sent. A file with a note that nobody can read or the database
   * refuses goes aside, and no start gives a form it may name. `failed` reports each.
   */
  readonly replay: (
    workspace: Workspace,
    failed: (error: unknown) => void,
  ) => Promise<readonly WaitingForm[]>;
}

/** Whether anything is at `path`, a link that leads nowhere too. */
const isThere = (path: string) => lstatSync(path, { throwIfNoEntry: false }) !== undefined;

/** What `parse` reads in `file`, or nothing without a file. `unread` hears why it can't be read. */
function attempt<A>(file: string, parse: (text: string) => A, unread: (error: unknown) => void) {
  try {
    return [parse(readFileSync(file, "utf8"))];
  } catch (error) {
    if (!isMissing(error) || isThere(file)) unread(error);
    return [];
  }
}

/** Gives `file` a name of its own beside it, so what the app could not take in there stays. */
function setAside(folder: string, file: string, count = 1): void {
  const aside = join(folder, `held-notes-unread-${String(count)}.json`);
  if (isThere(aside)) setAside(folder, file, count + 1);
  else if (isThere(file)) renameSync(file, aside);
}

/** Makes `path` hold `text` before it returns. With none, the file goes. */
function put(path: string, text: string | undefined): void {
  if (text === undefined) return removeFilesSync([path]);
  const fresh = `${path}.new`;
  const fd = openSync(fresh, "w", PRIVATE_FILE_MODE);
  try {
    writeFileSync(fd, text);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(fresh, path);
}

const formOf = (record: HeldRecord) => ("note" in record ? record.note.form : record.form);

/** The journal of the workspace in `folder`. */
export function heldJournal(folder: string): HeldJournal {
  const file = join(folder, HELD_JOURNAL);
  // The ids of the forms that nobody knows to have been sent or not.
  const unsureFile = join(folder, "held-unsure.json");
  // What the last start could not write down. Until it is, no note takes the place of the file.
  let owed: (() => void) | undefined;
  const write = (records: readonly HeldRecord[]) => {
    owed?.();
    owed = undefined;
    put(file, records.length === 0 ? undefined : written(records));
  };
  return {
    write,
    replay: async (workspace, failed) => {
      let isWhole = true;
      const unread = (error: unknown) => {
        isWhole = false;
        failed(error);
      };
      const known = attempt(unsureFile, parseIds, unread).flat();
      const refused: string[] = [];
      for (const one of attempt(file, parseList, unread).flat()) {
        let form: string | undefined;
        try {
          const record = parseRecord(one);
          form = formOf(record);
          await workspace(keepRecord(record));
        } catch (error) {
          if (form === undefined) unread(error);
          else {
            refused.push(form);
            failed(error);
          }
        }
      }
      const waiting = await workspace(waitingForms);
      const unsure = waiting.filter(
        ({ form }) => !isWhole || known.includes(form) || refused.includes(form),
      );
      owed = () => {
        // The list first, so a stop between the two leaves no form that only the file names.
        const ids = unsure.map(({ form }) => form);
        put(unsureFile, ids.length === 0 ? undefined : JSON.stringify(ids));
        if (!isWhole || refused.length > 0) setAside(folder, file);
      };
      try {
        write([]);
      } catch (error) {
        failed(error);
        return [];
      }
      return waiting.filter((one) => !unsure.includes(one));
    },
  };
}
