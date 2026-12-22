import type { HeldRecord } from "@applycalm/core/held-forms";
import type { HeldOptions } from "./held-lines.ts";
import type { OneAtATime } from "./one-at-a-time.ts";
import type { Workspace } from "./workspace.ts";

interface PendingWrite {
  readonly write: () => Parameters<Workspace>[0];
  attempted: boolean;
}

/** A replacement depends on the form whose history it removes. */
export interface NoteTarget {
  readonly application: number;
  readonly form: string;
  readonly replaced?: string | undefined;
  /** What the journal keeps of the note until the database has it. */
  readonly record: HeldRecord;
  /** A failed correction can still close a form that Quit stopped before release. */
  readonly closeHeld?: PendingWrite & { held: () => boolean; saved: () => void };
}

interface Note extends NoteTarget, PendingWrite {
  readonly kept: () => void;
  // Whether its turn came, so it is never written before a write queued ahead of it, as a Send it's.
  due: boolean;
  readonly reported: Set<string>;
  // Whether its page was told it is not kept, so its card offers no Send it on a form gone.
  told: boolean;
}

/** The notes of the forms held, kept one at a time, and those not kept yet, oldest first. */
export interface Notes {
  phase: "open" | "stopping" | "flushing" | "last";
  readonly options: HeldOptions;
  readonly writes: OneAtATime;
  readonly pending: Set<Note>;
  /** Whether the journal holds notes, which it drops as the database takes them. */
  journaled?: boolean;
  /** Why the journal could not be written, reported once while it stays so. */
  journalError?: string;
  // Quit can wait for one scheduled retry without waiting forever on a failed disk.
  retry?: {
    readonly ready: Promise<void>;
    readonly finish: () => void;
    readonly failed: readonly Note[];
  };
}

// How long a held form's note not kept waits before it is tried again, as a full disk may clear.
const RETRY_MS = 10_000;

/** `HeldOptions.later` by the clock. */
export const retryInAWhile = (retry: () => void) => {
  setTimeout(retry, RETRY_MS);
};

/** The app can end before a note is kept, so the journal has it until then. */
export function journal(notes: Notes) {
  const { options, pending } = notes;
  if (options.journal === undefined) return;
  try {
    options.journal([...pending].map((note) => note.record));
    notes.journaled = pending.size > 0;
    delete notes.journalError;
  } catch (error) {
    // The note still waits on the database, and the file stays as it was.
    if (notes.journalError !== String(error)) options.failed(error);
    notes.journalError = String(error);
  }
}

/** Two writes can share an error notice while each still needs its own first attempt. */
async function written(
  notes: Notes,
  attempt: PendingWrite,
  reported: Set<string>,
): Promise<boolean> {
  const { options } = notes;
  const first = !attempt.attempted;
  attempt.attempted = true;
  try {
    await options.workspace(attempt.write());
  } catch (error) {
    const message = String(error);
    if (!reported.has(message)) {
      reported.add(message);
      options.failed(error);
    }
    journal(notes);
    // A late answer may get its first write only after an older note succeeds.
    if (first && notes.phase === "last") return written(notes, attempt, reported);
    return false;
  }
  return true;
}

/** A closed feed must not interrupt the remaining saves. */
export function tellFeed(options: HeldOptions, application: number) {
  try {
    options.changed(application);
  } catch (error) {
    options.failed(error);
  }
}

function finishNote(notes: Notes, note: Note) {
  notes.pending.delete(note);
  if (notes.journaled) journal(notes);
  note.kept();
  tellFeed(notes.options, note.application);
}

/** Keep the owner until the save succeeds. Chromium can still confirm cancellation during it. */
async function saveCancellation(notes: Notes, note: Note) {
  const { application, form, closeHeld } = note;
  if (!closeHeld?.held()) return;
  if (!(await written(notes, closeHeld, note.reported))) return;
  closeHeld.saved();
  // The browser may have queued the same end while the transaction was open.
  for (const queued of notes.pending) {
    if (!queued.due && queued.form === form && queued.application === application)
      finishNote(notes, queued);
  }
  finishNote(notes, note);
}

/** A replacement removes the old release in the same transaction as its new hold. */
async function saveAfterCorrections(notes: Notes, waiting: readonly Note[], finalSave: boolean) {
  const missing = new Set<string>();
  const byForm = Map.groupBy(waiting, (note) => note.form);
  for (const note of waiting) {
    if (note.closeHeld) {
      if (finalSave) await saveCancellation(notes, note);
      continue;
    }
    if (missing.has(note.form) || (note.replaced !== undefined && missing.has(note.replaced))) {
      missing.add(note.form);
      continue;
    }
    // A saved end settles the form even if its release marker remains in history.
    const prior = byForm.get(note.replaced ?? note.form) ?? [];
    const correction = prior.find((old) => old.closeHeld);
    const reportEnd = finalSave && note.replaced === undefined;
    const reported = reportEnd ? note.reported : (correction?.reported ?? note.reported);
    if (!(await written(notes, note, reported))) {
      if (note.replaced !== undefined) missing.add(note.form);
      continue;
    }
    for (const old of prior) {
      if (old !== note && notes.pending.delete(old)) old.kept();
    }
    finishNote(notes, note);
  }
}

/** Keep holds and ends in order. A correction removes only its own form's release marker. */
async function keepPending(notes: Notes): Promise<void> {
  const { options, pending } = notes;
  const stuck = new Set<number>();
  const correcting = new Map<string, number>();
  const waiting: Note[] = [];
  // Reads can still run while Quit waits for the scheduled retry.
  const finalSave = notes.phase === "last" && notes.retry === undefined;
  const canFinish = finalSave || notes.phase === "open";
  for (const note of pending) {
    // The notes after one whose turn has not come are newer still.
    if (!note.due) break;
    // A tab can name a lapsed form from another job. Only the same job replaces its history.
    const waits =
      correcting.get(note.form) === note.application ||
      (note.replaced !== undefined && correcting.get(note.replaced) === note.application);
    // A correction removes only its own marker. Pass a blocked write when the end or
    // replacement can follow the correction in this same pass.
    const blocked = stuck.has(note.application);
    const ready = !blocked || (canFinish && note.closeHeld !== undefined);
    if (!waits && ready && (await written(notes, note, note.reported))) {
      if (blocked) correcting.set(note.form, note.application);
      finishNote(notes, note);
      continue;
    }
    if (waits || note.closeHeld) {
      correcting.set(note.form, note.application);
      waiting.push(note);
    } else stuck.add(note.application);
    const first = !note.told;
    note.told = true;
    if (first) tellFeed(options, note.application);
  }
  // Other tabs' answers get their turn first.
  if (canFinish) await saveAfterCorrections(notes, waiting, finalSave);
  if ([...pending].some((note) => note.due)) retryLater(notes);
  if (pending.size === 0 && notes.retry) {
    notes.retry.finish();
    delete notes.retry;
  }
}

/** A read of the job can still return saved history if a write fails. */
export async function keepAll(notes: Notes): Promise<void> {
  try {
    await keepPending(notes);
  } catch (error) {
    notes.options.failed(error);
    retryLater(notes);
  }
}

/** Keeps the notes not kept yet in turn, and reports what goes wrong there, as nothing waits on it. */
function inTurn(notes: Notes, note: Note) {
  void notes.writes
    .inTurn(async () => {
      note.due = true;
      await keepAll(notes);
      // Give an older failure one more chance to unblock this answer.
      if (notes.phase === "last" && !note.attempted && notes.pending.has(note))
        await keepAll(notes);
    })
    .catch(notes.options.failed);
}

/** A timer for notes already saved must not consume a later failure's retry. */
function retryLater(notes: Notes) {
  const { later } = notes.options;
  if (later === undefined || notes.phase === "last") return;
  const pending = (note: Note) => notes.pending.has(note);
  if (notes.retry?.failed.some(pending)) return;
  const next = Promise.withResolvers<void>();
  const failed = [...notes.pending].filter((note) => note.attempted);
  const retry = { ready: next.promise, finish: next.resolve, failed };
  notes.retry = retry;
  later(() => {
    const flushing = notes.phase === "flushing";
    // A save already in progress may clear this timer's entire batch.
    void notes.writes
      .inTurn(async () => {
        if (notes.retry !== retry) return;
        delete notes.retry;
        if (flushing && failed.some(pending)) notes.phase = "last";
        await keepAll(notes);
      })
      .catch(notes.options.failed);
    retry.finish();
  });
}

/** Queue the write and update the feed once it succeeds. */
export function keepNote(
  notes: Notes,
  target: NoteTarget,
  write: () => Parameters<Workspace>[0],
  kept: () => void,
) {
  // The first correction already ran in the write queue, ahead of any waiting read.
  const attempted = target.closeHeld !== undefined;
  const note: Note = {
    ...target,
    write,
    kept,
    due: attempted,
    attempted,
    reported: new Set(),
    told: false,
  };
  notes.pending.add(note);
  // The window may close, and the app end, before the database's turn comes.
  if (notes.phase !== "open") journal(notes);
  inTurn(notes, note);
  return note;
}
