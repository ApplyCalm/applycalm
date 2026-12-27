// The line each form the guard held shows in the feed, with Send it (ARCHITECTURE §4.4), kept on
// the application whose turn uses the tab. A form held while a turn drives the tab gives the tab to
// the person, as a button the guard refused does. A change here is the owner's to read (rule 28).
import {
  type FormEnd,
  type FormWatch,
  type HeldForm,
  sendForm,
} from "@applycalm/browser-engine/held";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { letGoAlone } from "@applycalm/core/delivery";
import {
  type HeldRecord,
  noteHeld,
  noteHeldEnded,
  noteLetGo,
  takeBackLetGo,
} from "@applycalm/core/held-forms";
import { Effect } from "effect";
import {
  journal,
  keepAll,
  keepNote,
  type Notes,
  type NoteTarget,
  retryInAWhile,
  tellFeed,
} from "./held-note-queue.ts";
import type { HeldJournal } from "./held-journal.ts";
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
    sends: (id: number, tab: number) => current()?.sentByPerson(id, tab),
  };
}

/** The forms held on the app's tab. `journal` keeps how one ended when the database will not. */
export const appHeldLines = (
  current: () => JobRuns | undefined,
  given: Pick<HeldOptions, "workspace" | "changed" | "failed"> & { readonly journal: HeldJournal },
): HeldLines =>
  heldLines({
    ...given,
    ...heldBy(current),
    journal: given.journal.write,
    later: retryInAWhile,
  });

export interface HeldOptions {
  readonly workspace: Workspace;
  /**
   * The application whose line shows a form the guard refused now: the one whose turn drives the
   * tab, or, while no turn works, the one whose turn last used it. Undefined while no line can
   * show it, as while a fit or tailoring turn works, or a job link's before its handoff: the form
   * is then cancelled (§4.4).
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
  /** Gives the person the tab of `application`'s turn still starting, as their Send it acts on `tabId`. */
  readonly sends: (application: number, tabId: number) => void;
  readonly changed: (application: number) => void;
  /** Reports a note that could not be kept, as the error log and the page's notice do. */
  readonly failed: (error: unknown) => void;
  /**
   * Runs `retry` a while later, so a note not kept is tried again though nothing else happens.
   * Without it, such a note waits for the next note or read (Next 347).
   */
  readonly later?: (retry: () => void) => void;
  /** Keeps the notes the database has not taken, for the next start, before it returns. */
  readonly journal?: (records: readonly HeldRecord[]) => void;
}

export interface HeldLines {
  /** What the tabs tell of each form they hold. */
  readonly watch: Required<FormWatch>;
  /** The forms still held or on their way, except those waiting on a correction. */
  readonly open: (application: number) => string[];
  /** Whether any application has a form held or on its way. */
  readonly any: () => boolean;
  /**
   * The person's Send it on the line of the form `form`, which `application`'s feed shows, and
   * whether the form went. `holds` says whether who asks may send a form of a tab, asked again as
   * the form is about to go.
   */
  readonly send: (application: number, form: string, holds?: Holds) => Promise<boolean>;
  /** Stop accepting forms and presses, then save outstanding notes before exit. */
  readonly quit: (stopping?: Promise<void>) => Promise<void>;
  /**
   * The forms `application`'s feed shows that Send it may still send, whichever application has
   * each tab: held, or pressed and still writing the note.
   */
  readonly formsOf: (application: number, tabId?: number) => ReadonlySet<string>;
  /** The tab that holds the form `form`, or nothing once it is gone. */
  readonly tabOf: (form: string) => number | undefined;
  /** Disable Send it while another turn has the tab, or an end or correction awaits saving. */
  readonly waiting: (application: number) => string[];
  /** Read between writes so saved notes agree with `open` and `waiting` (Next 347). */
  readonly betweenNotes: <T>(read: () => Promise<T>) => Promise<T>;
}

type Holds = (tab: number) => boolean;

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

type Release = "pressed" | "correcting";

/** What Send it reads and marks: the line of each form held, and the forms let go. */
interface Sending {
  readonly notes: Notes;
  readonly owners: Map<string, Line>;
  readonly letGo: Map<string, Release>;
  readonly sent: Set<string>;
}

/** The Send it that asks, and which tabs' forms it may send. */
interface Asked {
  readonly application: number;
  readonly form: string;
  readonly holds: Holds;
}

/**
 * The person's Send it on the form `form` in `application`'s feed. A form another application's
 * feed shows, one gone since the page drew it, or one already on its way is not sent, and leaves
 * the tab to whichever turn drives it now. Nor is one whose tab another application's turn has.
 */
async function letGoOf(sending: Sending, { application, form, holds }: Asked): Promise<boolean> {
  const { notes, letGo } = sending;
  const { options, writes } = notes;
  const eligible = () => {
    const line = sending.owners.get(form);
    if (line === undefined || !holds(line.tab)) return false;
    return notes.phase === "open" && mayGo(options, application, line);
  };
  const tab = sending.owners.get(form)?.tab;
  if (tab === undefined || !eligible() || letGo.has(form)) return false;
  // Marked first, so a press while the note is written does nothing.
  letGo.set(form, "pressed");
  const pressed = new Date().toISOString();
  try {
    options.sends(application, tab);
    // The note goes first, so a form on its way when the app quits says no answer, never unsent.
    const saved = await writes.inTurn(async () => {
      if (!eligible()) return false;
      // With whose tab it is, so no press sends a form on a run that says the agent has it. Another
      // application for the job may have been sent since the press looked, which its notice says.
      const kept = await options.workspace(
        letGoAlone(application, form, pressed, tabOwners.isOwn(tab)),
      );
      if (!kept) options.changed(application);
      return kept;
    });
    if (!saved) {
      letGo.delete(form);
      return false;
    }
  } catch (error) {
    // A press that fails sends nothing, and the card's Send it works again.
    letGo.delete(form);
    throw error;
  }
  // The page can replace or drop the form while its release is being saved.
  if (eligible()) {
    const went = sendForm(form);
    if (went) sending.sent.add(form);
    return went;
  }
  await correctRelease(sending, { application, form, pressed });
  return false;
}

/** One press of Send it. A correction names it, so it takes back no later one. */
interface Press {
  readonly application: number;
  readonly form: string;
  readonly pressed: string;
}

/** An end or replacement can settle the form before the correction gets its turn. */
async function correctRelease(sending: Sending, press: Press) {
  const { application, form, pressed } = press;
  const { notes, letGo, owners, sent } = sending;
  const record = { kind: "backTaken", ...press } as const;
  const dependsOnForm = (item: NoteTarget) =>
    item.application === application && (item.form === form || item.replaced === form);
  // A press in the page may have sent the form meanwhile, so its note stays.
  const undo = () => (sent.has(form) ? Effect.void : takeBackLetGo(application, form, pressed));
  const settled = () => {
    if (!sent.has(form)) letGo.delete(form);
  };
  try {
    await notes.writes.inTurn(async () => {
      if (owners.has(form) || [...notes.pending].some(dependsOnForm))
        await notes.options.workspace(undo());
    });
  } catch (error) {
    // A second press must wait or the correction could erase the next release.
    letGo.set(form, "correcting");
    const closeHeld = {
      attempted: false,
      write: () => noteHeldEnded(application, { form, sent: false }),
      held: () => owners.has(form) && !sent.has(form),
      saved: () => owners.delete(form),
    };
    const target = { application, form, record, closeHeld };
    const correction = keepNote(notes, target, undo, settled);
    // The caller reports this error. The retry must not repeat the notice.
    correction.reported.add(String(error));
    // The correction already had its turn. Keep it ahead of its dependants and later writes.
    const pending = [...notes.pending];
    const index = pending.findIndex((item) => !item.due || dependsOnForm(item));
    for (const item of pending.slice(index, -1)) {
      notes.pending.delete(item);
      notes.pending.add(item);
    }
    journal(notes);
    throw error;
  }
  settled();
}

/**
 * The person's own press in the page sends the form `form`. It is noted as Send it notes its own,
 * but a note that cannot be kept stops no press of theirs, so it is tried again later.
 */
async function letGoInPage(sending: Sending, form: string): Promise<void> {
  const { notes, owners, letGo, sent } = sending;
  const application = owners.get(form)?.application;
  if (application === undefined) return;
  letGo.set(form, "pressed");
  sent.add(form);
  const record = { kind: "letGo", application, form, pressed: new Date().toISOString() } as const;
  const write = () => noteLetGo(application, form, record.pressed);
  keepNote(notes, { application, form, record }, write, () => undefined);
  await notes.writes.inTurn(async () => undefined);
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
  const presses = new Set<Promise<boolean>>();
  const { notes } = sending;
  return {
    send: async (application: number, form: string, holds: Holds = () => true) => {
      if (notes.phase !== "open") return false;
      const press = letGoOf(sending, { application, form, holds });
      presses.add(press);
      try {
        const went = await press;
        notes.options.changed(application);
        return went;
      } finally {
        presses.delete(press);
      }
    },
    quit: async (stopping?: Promise<void>) => {
      notes.phase = "stopping";
      if (notes.pending.size > 0) journal(notes);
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

function queueEnd(
  notes: Notes,
  target: Omit<NoteTarget, "record">,
  end: FormEnd,
  shown: Map<string, number>,
) {
  const { application, form } = target;
  const noted = { form, sent: end === "sent", at: new Date().toISOString() };
  const note = end === "noAnswer" ? { ...noted, noAnswer: true as const } : noted;
  const write = () => noteHeldEnded(application, note);
  const record = { kind: "ended", application, note } as const;
  keepNote(notes, { ...target, record }, write, () => shown.delete(form));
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
    const record = { kind: "held", application, note, replaced } as const;
    keepNote(notes, { application, form: form.id, replaced, record }, write, () => {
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
      letGo: (form) => letGoInPage(sending, form.id),
      ended,
    },
    open: (application) =>
      [...shown]
        .filter(([form, of]) => of === application && owners.has(form) && open(form))
        .map(([form]) => form),
    any: () => owners.size > 0,
    formsOf: (application, tabId) => formsOnLine(owners, sent, application, tabId),
    tabOf: (form) => owners.get(form)?.tab,
    waiting: (application) => waitingForms(sending, shown, application),
    betweenNotes: (read) =>
      writes.inTurn(async () => {
        await keepAll(notes);
        return read();
      }),
  };
}
