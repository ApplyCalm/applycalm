// The line each form the guard held shows in the feed, with Send it (ARCHITECTURE §4.4), kept on
// the application whose turn uses the tab. A form held while a turn drives the tab gives the tab to
// the person, as a button the guard refused does. A change here is the owner's to read (rule 28).
import {
  dropForms,
  type FormEnd,
  type FormWatch,
  type HeldForm,
  sendForm,
} from "@applycalm/browser-engine/held";
import { noteHeld, noteHeldEnded, noteLetGo, takeBackLetGo } from "@applycalm/core/held-forms";
import { type OneAtATime, oneAtATime } from "./one-at-a-time.ts";
import type { Workspace } from "./workspace.ts";

export interface HeldOptions {
  readonly workspace: Workspace;
  /**
   * The application whose line shows a form the guard refused now: the one whose turn drives the
   * tab, or, while no turn works, the one whose turn last used it. Undefined while no line can
   * show it, as while a job link's, fit or tailoring turn works, which never hands the tab over:
   * the form is then cancelled (§4.4).
   */
  readonly lineFor: (tabId?: number) => number | undefined;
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
}

export interface HeldLines {
  /** What the tabs tell of each form they hold. */
  readonly watch: FormWatch;
  /** The forms of `application` that may still end: held, or let go by Send it and on their way. */
  readonly open: (application: number) => string[];
  /** The person's Send it on the line of the form `form`, which `application`'s feed shows. */
  readonly send: (application: number, form: string) => Promise<void>;
  /**
   * The forms `application`'s feed shows that Send it may still send, whichever application has
   * each tab: held, or pressed and still writing the note.
   */
  readonly formsOf: (application: number, tabId?: number) => ReadonlySet<string>;
  /**
   * The forms held on `application`'s line, and not on their way, whose tab another application's
   * turn has now, so Send it sends nothing until the tab is back, and the card says why (Next 340).
   * With them, the forms gone whose end is not kept yet, which `open` leaves out, so a feed read
   * then offers no Send it on them (Next 344).
   */
  readonly waiting: (application: number) => string[];
  /**
   * Runs `read` between the notes' writes, so the notes it reads agree with `open` and `waiting`
   * read with them: a note kept in between shows its form neither held nor ended (Next 347).
   */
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

/** Whether `line` is `application`'s, on a tab another application's turn has now. */
function waits(options: HeldOptions, application: number, line: Line): boolean {
  return line.application === application && !mayGo(options, application, line);
}

/**
 * The forms on `application`'s line in `shown` that no tab holds now, as each ended or a newer one
 * took its line, but whose note says so only once it is kept (Next 344).
 */
function gone(
  shown: ReadonlyMap<string, number>,
  owners: ReadonlyMap<string, Line>,
  application: number,
) {
  return [...shown]
    .filter(([form, of]) => of === application && !owners.has(form))
    .map(([form]) => form);
}

/** What the notes of the forms held change: the line of each form held, and of each noted. */
interface Notes {
  readonly options: HeldOptions;
  readonly owners: Map<string, Line>;
  readonly shown: Map<string, number>;
  readonly writes: OneAtATime;
}

/**
 * Keeps the note `write` of `application`'s line in turn, then runs `kept`. A note that is not
 * kept is reported, and `lost` runs in its place, so the card shows what the notes say, not a
 * form still ending until the app restarts (Next 347).
 */
function keepNote(
  notes: Notes,
  application: number,
  write: Parameters<Workspace>[0],
  then: { readonly kept: () => void; readonly lost?: () => void },
) {
  const { options, writes } = notes;
  void writes.inTurn(async () => {
    const done = await options.workspace(write).then(
      () => then.kept,
      (error: unknown) => {
        options.failed(error);
        return then.lost ?? then.kept;
      },
    );
    done();
    options.changed(application);
  });
}

/** Notes the form `form` held on `application`'s line, in place of the form `replaced`. */
function noteForm(notes: Notes, application: number, form: HeldForm, replaced?: string) {
  const { owners, shown } = notes;
  const unshow = () => (replaced === undefined ? undefined : shown.delete(replaced));
  keepNote(
    notes,
    application,
    noteHeld(application, { form: form.id, site: form.site }, replaced),
    {
      kept: () => {
        unshow();
        shown.set(form.id, application);
      },
      lost: () => {
        unshow();
        // No line shows a form whose note is not kept, so the guard cancels it, as it does one held
        // with no line to show it (§4.4). It left its line first, so its end notes nothing.
        if (owners.get(form.id)?.application !== application) return;
        owners.delete(form.id);
        dropForms(new Set([form.id]));
      },
    },
  );
}

/** What Send it reads and marks: the line of each form held, and the forms let go. */
interface Sending {
  readonly options: HeldOptions;
  readonly owners: ReadonlyMap<string, Line>;
  readonly letGo: Set<string>;
  readonly sent: Set<string>;
  readonly writes: ReturnType<typeof oneAtATime>;
}

/**
 * The person's Send it on the form `form` in `application`'s feed. A form another application's
 * feed shows, one gone since the page drew it, or one already on its way is not sent, and leaves
 * the tab to whichever turn drives it now. Nor is one whose tab another application's turn has.
 */
async function letGoOf(sending: Sending, application: number, form: string): Promise<void> {
  const { options, letGo, writes } = sending;
  const line = sending.owners.get(form);
  if (!mayGo(options, application, line) || letGo.has(form)) return;
  // Marked first, so a press while the note is written does nothing.
  letGo.add(form);
  try {
    options.sends(application);
    // The note goes first, so a form on its way when the app quits says no answer, never unsent.
    await writes.inTurn(() => options.workspace(noteLetGo(application, form)));
  } catch (error) {
    // A press that fails sends nothing, and the card's Send it works again.
    letGo.delete(form);
    throw error;
  }
  // Another application's turn may have taken the tab while the note was written, so the press
  // takes its note back, and the card's Send it works again after.
  if (mayGo(options, application, line)) {
    if (sendForm(form)) sending.sent.add(form);
    return;
  }
  try {
    await writes.inTurn(() => options.workspace(takeBackLetGo(application, form)));
  } finally {
    letGo.delete(form);
  }
}

/** The lines of the forms the tabs hold, each noted on its application's last run. */
export function heldLines(options: HeldOptions): HeldLines {
  const { changed } = options;
  // The line of each form held or on its way, from the moment it is held.
  const owners = new Map<string, Line>();
  // The same, once its note is kept, so the page reads no form open whose note is not there yet.
  const shown = new Map<string, number>();
  // The forms Send it let go, until each ends, so a press on a card still showing does nothing.
  const letGo = new Set<string>();
  // The forms of those that left this computer, until each ends.
  const sent = new Set<string>();
  // The notes are kept in the order the tabs told them, as a form can end as soon as it is held.
  const writes = oneAtATime();
  const notes = { options, owners, shown, writes };
  const ended = (form: { readonly id: string }, end: FormEnd) => {
    const application = owners.get(form.id)?.application;
    if (application === undefined) return;
    owners.delete(form.id);
    letGo.delete(form.id);
    sent.delete(form.id);
    const noted = { form: form.id, sent: end === "sent" };
    const note = end === "noAnswer" ? { ...noted, noAnswer: true as const } : noted;
    keepNote(notes, application, noteHeldEnded(application, note), {
      kept: () => shown.delete(form.id),
    });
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
    options.toPerson(application, form.tab);
    noteForm(notes, application, form, replaced);
  };
  return {
    watch: { takes: (tabId) => options.lineFor(tabId) !== undefined, held, ended },
    open: (application) =>
      [...shown]
        .filter(([form, of]) => of === application && owners.has(form))
        .map(([form]) => form),
    formsOf: (application, tabId) => formsOnLine(owners, sent, application, tabId),
    // A press still noting its form let go is taken back once the tab is lent, so that form waits.
    waiting: (application) => [
      ...[...owners]
        .filter(([form, line]) => !sent.has(form) && waits(options, application, line))
        .map(([form]) => form),
      ...gone(shown, owners, application),
    ],
    betweenNotes: (read) => writes.inTurn(read),
    send: async (application, form) => {
      await letGoOf({ options, owners, letGo, sent, writes }, application, form);
      changed(application);
    },
  };
}
