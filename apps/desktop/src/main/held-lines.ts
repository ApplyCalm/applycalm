// The line each form the guard held shows in the feed, with Send it (ARCHITECTURE §4.4), kept on
// the application whose turn uses the tab. A form held while a turn drives the tab gives the tab to
// the person, as a button the guard refused does. A change here is the owner's to read (rule 28).
import {
  type FormEnd,
  type FormWatch,
  type HeldForm,
  sendForm,
} from "@applycalm/browser-engine/held";
import { noteHeld, noteHeldEnded, noteLetGo, takeBackLetGo } from "@applycalm/core/held-forms";
import type { JobRuns } from "./job-run.ts";
import type { Runs } from "./job-tools.ts";
import { type OneAtATime, oneAtATime } from "./one-at-a-time.ts";
import type { Workspace } from "./workspace.ts";

/** A fill can hold a form while its tools start, before its fiber starts. */
export function heldRun(runs: Runs, id: number) {
  const latest = runs.latestRun.get(id);
  const working = latest?.over.aborted === false || runs.working.has(id);
  return { run: latest?.run, working };
}

/** The tab exists before the runs do. Until then there is no line to show a hold. */
export function heldBy(current: () => JobRuns | undefined) {
  return {
    lineFor: (tab?: number) => current()?.heldFor(tab),
    runForHold: (id: number) => current()?.runForHold(id),
    userOf: (tab: number) => current()?.sendsOn(tab),
    toPerson: (id: number, tab: number) => current()?.givePersonTab(id, tab),
    sends: (id: number) => current()?.sentByPerson(id),
  };
}

export interface HeldOptions {
  readonly workspace: Workspace;
  /**
   * The application whose line shows a form the guard refused now: the one whose turn drives the
   * tab, or, while no turn works, the one whose turn last used it. Undefined while no line can
   * show it, as while a job link's, fit or tailoring turn works, which never hands the tab over:
   * the form is then cancelled (§4.4).
   */
  readonly lineFor: (tabId?: number) => number | undefined;
  /** Capture the run before the hold waits behind another write. */
  readonly runForHold?: (application: number) => ReturnType<JobRuns["runForHold"]> | undefined;
  /**
   * The application whose turn has the tab `tabId` now, or last had it while none works. While
   * another application's turn starts on the first tab, that one, for a tab a page opened too.
   */
  readonly userOf: (tabId: number) => number | undefined;
  /** Gives the tab to the person if `application`'s turn drives it, as its line holds a form on `tabId`. */
  readonly toPerson: (application: number, tabId: number) => void;
  /** Gives the person the tab of `application`'s turn still starting, as their Send it acts on it. */
  readonly sends: (application: number) => void;
  readonly changed: (application: number) => void;
  /** Reports a note that could not be kept, as the error log and the page's notice do. */
  readonly failed: (error: unknown) => void;
  /**
   * Runs `retry` a while later, so a note not kept is tried again though nothing else happens.
   * Without it, such a note waits for the next note or read (Next 347).
   */
  readonly later?: (retry: () => void) => void;
}

export interface HeldLines {
  /** What the tabs tell of each form they hold. */
  readonly watch: FormWatch;
  /** The forms still held or on their way, except those waiting on a correction. */
  readonly open: (application: number) => string[];
  /** The person's Send it on the line of the form `form`, which `application`'s feed shows. */
  readonly send: (application: number, form: string) => Promise<void>;
  /** Stop accepting forms and presses, then save outstanding notes before exit. */
  readonly quit: (stopping?: Promise<void>) => Promise<void>;
  /**
   * The forms `application`'s feed shows that Send it may still send, whichever application has
   * each tab: held, or pressed and still writing the note.
   */
  readonly formsOf: (application: number, tabId?: number) => ReadonlySet<string>;
  /** Disable Send it while another turn has the tab, or an end or correction awaits saving. */
  readonly waiting: (application: number) => string[];
  /** Read between writes so saved notes agree with `open` and `waiting` (Next 347). */
  readonly betweenNotes: <T>(read: () => Promise<T>) => Promise<T>;
}

/** Where a form held or on its way shows: its application's line, and the tab that holds it. */
interface Line {
  readonly application: number;
  readonly tab: number;
}

/**
 * The forms on `application`'s line in `owners`, on the tab `tabId` if given, with one whose Send it
 * still writes its note, but none in `sent`, which went on their way and need no tab.
 */
function formsOnLine(
  owners: ReadonlyMap<string, Line>,
  sent: ReadonlySet<string>,
  application: number,
  tabId?: number,
) {
  const on = [...owners].filter(
    ([form, line]) =>
      line.application === application &&
      (tabId === undefined || line.tab === tabId) &&
      !sent.has(form),
  );
  return new Set(on.map(([form]) => form));
}

/** Whether `line` is `application`'s, on a tab no other application's turn has now. */
function mayGo(options: HeldOptions, application: number, line: Line | undefined): boolean {
  return line?.application === application && options.userOf(line.tab) === application;
}

/** A correction must finish before another press, even if the tab has come back. */
function waitingForms(sending: Sending, shown: ReadonlyMap<string, number>, application: number) {
  const { owners, sent, letGo, notes } = sending;
  const waiting = [...owners]
    .filter(
      ([form, line]) =>
        line.application === application &&
        !sent.has(form) &&
        (notes.phase !== "open" ||
          letGo.get(form) === "correcting" ||
          !mayGo(notes.options, application, line)),
    )
    .map(([form]) => form);
  // The feed must also disable Send it for a form that ended before its note was saved.
  const gone = [...shown]
    .filter(([form, of]) => of === application && !owners.has(form))
    .map(([form]) => form);
  return [...waiting, ...gone];
}

/** A replacement depends on the form whose history it removes. */
interface NoteTarget {
  readonly application: number;
  readonly form: string;
  readonly replaced?: string | undefined;
  /** A failed correction can still close a form that Quit stopped before release. */
  readonly closeHeld?: () => boolean;
}

interface Note extends NoteTarget {
  // Made at its turn, so it notes what holds then, as whether its form still waits.
  readonly write: () => Parameters<Workspace>[0];
  readonly kept: () => void;
  // Whether its turn came, so it is never written before a write queued ahead of it, as a Send it's.
  due: boolean;
  // Whether a write of it failed and was reported, so trying it again reports nothing more.
  reported: boolean;
  // Whether its page was told it is not kept, so its card offers no Send it on a form gone.
  told: boolean;
}

/** The notes of the forms held, kept one at a time, and those not kept yet, oldest first. */
interface Notes {
  phase: "open" | "stopping" | "flushing" | "last";
  readonly options: HeldOptions;
  readonly writes: OneAtATime;
  readonly pending: Set<Note>;
  // Quit can wait for one scheduled retry without waiting forever on a failed disk.
  retry?: {
    readonly ready: Promise<void>;
    readonly finish: () => void;
    readonly failed: readonly Note[];
  };
}

/** Writes `note`, and says whether that ended well. Its first failure is reported. */
async function written(notes: Notes, note: Note, fallback?: Note["write"]): Promise<boolean> {
  const { options } = notes;
  try {
    await options.workspace((fallback ?? note.write)());
  } catch (error) {
    if (note.reported) return false;
    note.reported = true;
    options.failed(error);
    // A late answer may get its first write only after an older note succeeds.
    if (!fallback && notes.phase === "last") return written(notes, note);
    return false;
  }
  return true;
}

/** A closed feed must not interrupt the remaining saves. */
function tellFeed(options: HeldOptions, application: number) {
  try {
    options.changed(application);
  } catch (error) {
    options.failed(error);
  }
}

function finishNote(notes: Notes, note: Note) {
  notes.pending.delete(note);
  note.kept();
  tellFeed(notes.options, note.application);
}

/** A replacement removes the old release in the same transaction as its new hold. */
async function saveAfterCorrections(notes: Notes, waiting: readonly Note[], finalSave: boolean) {
  const missing = new Set<string>();
  const byForm = Map.groupBy(waiting, (note) => note.form);
  for (const note of waiting) {
    if (note.closeHeld) {
      if (!finalSave || !note.closeHeld()) continue;
      const { application, form } = note;
      const write = () => noteHeldEnded(application, { form, sent: false });
      if (await written(notes, note, write)) finishNote(notes, note);
      continue;
    }
    if (missing.has(note.form) || (note.replaced !== undefined && missing.has(note.replaced))) {
      missing.add(note.form);
      continue;
    }
    if (note.replaced === undefined && (!finalSave || note.reported)) continue;
    const prior = note.replaced === undefined ? [] : (byForm.get(note.replaced) ?? []);
    // The caller has already reported the failed release that this replacement corrects.
    const correction = prior.find((old) => old.closeHeld);
    if (!(await written(notes, correction ?? note, note.write))) {
      if (note.replaced !== undefined) missing.add(note.form);
      continue;
    }
    for (const old of prior) {
      if (notes.pending.delete(old)) old.kept();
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
  for (const note of pending) {
    // The notes after one whose turn has not come are newer still.
    if (!note.due) break;
    // A tab can name a lapsed form from another job. Only the same job replaces its history.
    const waits =
      correcting.get(note.form) === note.application ||
      (note.replaced !== undefined && correcting.get(note.replaced) === note.application);
    if (!waits && !stuck.has(note.application) && (await written(notes, note))) {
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
  if (finalSave || notes.phase === "open") await saveAfterCorrections(notes, waiting, finalSave);
  if ([...pending].some((note) => note.due)) retryLater(notes);
  if (pending.size === 0 && notes.retry) {
    notes.retry.finish();
    delete notes.retry;
  }
}

/** A read of the job can still return saved history if a write fails. */
async function keepAll(notes: Notes): Promise<void> {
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
      if (notes.phase === "last" && !note.reported && notes.pending.has(note)) await keepAll(notes);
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
  const failed = [...notes.pending].filter((note) => note.reported);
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
function keepNote(
  notes: Notes,
  target: NoteTarget,
  write: () => Parameters<Workspace>[0],
  kept: () => void,
) {
  const note: Note = { ...target, write, kept, due: false, reported: false, told: false };
  notes.pending.add(note);
  inTurn(notes, note);
  return note;
}

type Release = "pressed" | "correcting";

/** What Send it reads and marks: the line of each form held, and the forms let go. */
interface Sending {
  readonly notes: Notes;
  readonly owners: Map<string, Line>;
  readonly letGo: Map<string, Release>;
  readonly sent: Set<string>;
}

/**
 * The person's Send it on the form `form` in `application`'s feed. A form another application's
 * feed shows, one gone since the page drew it, or one already on its way is not sent, and leaves
 * the tab to whichever turn drives it now. Nor is one whose tab another application's turn has.
 */
async function letGoOf(sending: Sending, application: number, form: string): Promise<void> {
  const { notes, letGo } = sending;
  const { options, writes } = notes;
  const eligible = () =>
    notes.phase === "open" && mayGo(options, application, sending.owners.get(form));
  if (!eligible() || letGo.has(form)) return;
  // Marked first, so a press while the note is written does nothing.
  letGo.set(form, "pressed");
  try {
    options.sends(application);
    // The note goes first, so a form on its way when the app quits says no answer, never unsent.
    const saved = await writes.inTurn(async () => {
      if (!eligible()) return false;
      await options.workspace(noteLetGo(application, form));
      return true;
    });
    if (!saved) {
      letGo.delete(form);
      return;
    }
  } catch (error) {
    // A press that fails sends nothing, and the card's Send it works again.
    letGo.delete(form);
    throw error;
  }
  // The page can replace or drop the form while its release is being saved.
  if (eligible()) {
    if (sendForm(form)) sending.sent.add(form);
    return;
  }
  const undo = () => takeBackLetGo(application, form);
  try {
    await writes.inTurn(() => options.workspace(undo()));
  } catch (error) {
    // A second press must wait or the correction could erase the next release.
    letGo.set(form, "correcting");
    const closeHeld = () => sending.owners.delete(form);
    const correction = keepNote(notes, { application, form, closeHeld }, undo, () =>
      letGo.delete(form),
    );
    // The caller reports this error. The retry must not repeat the notice.
    correction.reported = true;
    throw error;
  }
  letGo.delete(form);
}

/** A site can answer while an earlier write runs, adding another write behind it. */
async function drain(writes: OneAtATime) {
  let tail: Promise<unknown>;
  do {
    tail = writes.idle();
    await tail;
  } while (tail !== writes.idle());
}

/** The window can stay visible while a turn stops or storage recovers. */
function disablePresses({ owners, sent, notes }: Sending) {
  const applications = new Set(
    [...owners].filter(([form]) => !sent.has(form)).map(([, line]) => line.application),
  );
  for (const id of applications) tellFeed(notes.options, id);
}

/** A press can queue a correction after its first write. Quit waits for both. */
function actions(sending: Sending) {
  const presses = new Set<Promise<void>>();
  const { notes } = sending;
  return {
    send: async (application: number, form: string) => {
      if (notes.phase !== "open") return;
      const press = letGoOf(sending, application, form);
      presses.add(press);
      try {
        await press;
        notes.options.changed(application);
      } finally {
        presses.delete(press);
      }
    },
    quit: async (stopping?: Promise<void>) => {
      notes.phase = "stopping";
      try {
        disablePresses(sending);
        await stopping;
      } finally {
        await Promise.allSettled(presses);
        // A retry during shutdown can finish before the last press queues its correction.
        notes.phase = notes.options.later === undefined ? "last" : "flushing";
        await notes.writes.inTurn(() => keepAll(notes));
        await drain(notes.writes);
        notes.phase = "last";
        if (notes.pending.size > 0) await notes.retry?.ready;
        await drain(notes.writes);
      }
    },
  };
}

function queueEnd(notes: Notes, target: NoteTarget, end: FormEnd, shown: Map<string, number>) {
  const { application, form } = target;
  const noted = { form, sent: end === "sent", at: new Date().toISOString() };
  const note = end === "noAnswer" ? { ...noted, noAnswer: true as const } : noted;
  const write = () => noteHeldEnded(application, note);
  keepNote(notes, target, write, () => shown.delete(form));
}

/** The lines of the forms the tabs hold, each noted on its application's last run. */
export function heldLines(options: HeldOptions): HeldLines {
  // The line of each form held or on its way, from the moment it is held.
  const owners = new Map<string, Line>();
  // The same, once its note is kept, so the page reads no form open whose note is not there yet.
  const shown = new Map<string, number>();
  // The forms Send it let go, until each ends, so a press on a card still showing does nothing.
  const letGo = new Map<string, Release>();
  // The forms of those that left this computer, until each ends.
  const sent = new Set<string>();
  // The notes are kept in the order the tabs told them, as a form can end as soon as it is held.
  const writes = oneAtATime();
  const notes: Notes = { options, writes, pending: new Set(), phase: "open" };
  const sending = { notes, owners, letGo, sent };
  const ended = (form: { readonly id: string }, end: FormEnd) => {
    const application = owners.get(form.id)?.application;
    if (application === undefined) return;
    owners.delete(form.id);
    letGo.delete(form.id);
    sent.delete(form.id);
    queueEnd(notes, { application, form: form.id }, end, shown);
  };
  const held = (form: HeldForm, prior: string | undefined) => {
    const application = options.lineFor(form.tab);
    if (application === undefined) throw new Error("A form was held with no line to show it");
    // A form held on another application's line ends there, unsent, as the newer takes no line of
    // that application's.
    const other =
      prior !== undefined && owners.has(prior) && owners.get(prior)?.application !== application;
    if (other) ended({ id: prior }, "unsent");
    const replaced = other ? undefined : prior;
    owners.set(form.id, { application, tab: form.tab });
    if (replaced !== undefined) owners.delete(replaced);
    const run = options.runForHold?.(application);
    const note = { form: form.id, site: form.site, at: new Date().toISOString(), ...run };
    options.toPerson(application, form.tab);
    // A form gone before its note is kept waits on the person no more (Next 347).
    const write = () => noteHeld(application, note, replaced, owners.has(form.id));
    keepNote(notes, { application, form: form.id, replaced }, write, () => {
      // Its note drops the notes of this application's line only.
      if (replaced !== undefined && shown.get(replaced) === application) shown.delete(replaced);
      shown.set(form.id, application);
    });
  };
  const open = (form: string) =>
    sent.has(form) || (notes.phase === "open" && letGo.get(form) !== "correcting");
  return {
    ...actions(sending),
    watch: {
      takes: (tabId) => notes.phase === "open" && options.lineFor(tabId) !== undefined,
      held,
      ended,
    },
    open: (application) =>
      [...shown]
        .filter(([form, of]) => of === application && owners.has(form) && open(form))
        .map(([form]) => form),
    formsOf: (application, tabId) => formsOnLine(owners, sent, application, tabId),
    waiting: (application) => waitingForms(sending, shown, application),
    betweenNotes: (read) =>
      writes.inTurn(async () => {
        await keepAll(notes);
        return read();
      }),
  };
}
