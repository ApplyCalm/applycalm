// The main process keeps a CV import while the person visits another page. File imports and the
// running agent end at quit. A restart restores the last saved page or answers and any review edits.
import type { CvFileRow } from "../shared/import.ts";
import { fieldNames } from "@applycalm/core/import-fields";
import type { ImportReview, ImportSave } from "@applycalm/core/import-review";
import type { FindAnswer, FindResult, Saved, SaveResult } from "../shared/import-review.ts";
import type {
  ImportField,
  ImportFor,
  ImportState,
  ImportStatus,
  StartFrom,
} from "../shared/import-state.ts";
import type { Agent } from "../shared/job.ts";
import { type CvImport, openCvImport, type ReadSource } from "./cv-files.ts";
import { type GivenText, isGiven } from "./cv-given.ts";
import type { Drafts } from "./cv-drafts.ts";
import { draftsOf, lost } from "./cv-kept-draft.ts";
import type { GivenDraft } from "./cv-given-draft.ts";
import type { GoesTo, ImportFlow } from "./cv-import-flow.ts";
import {
  agreesIn,
  type Came,
  type LastSaved,
  type PhoneSave,
  pressesOf,
} from "./cv-import-press.ts";
import { agentWatch, ranBy, type RunAgent } from "./run-agent.ts";

export type Phase =
  | { readonly kind: "files" | "failed" }
  | { readonly kind: "reading"; readonly since: string }
  | { readonly kind: "answered"; readonly result: FindAnswer; readonly agent: RunAgent }
  | {
      readonly kind: "review";
      readonly id: number;
      /** The fields the review has, of which alone the page keeps a change. */
      fields: ReadonlySet<string>;
      readonly values: Map<string, string>;
      saveFailed: boolean;
    };

export interface KeptOptions {
  readonly flow: ImportFlow;
  /** Whether the application still waits for its CV. */
  readonly atWork: (application: number) => Promise<boolean>;
  /** Tells the page that the import moved on. */
  readonly changed: () => void;
  /** Hears the CVs of a Save a CV built with the agent goes on from, and how much it left out. */
  readonly built?: (cvs: readonly number[], unsaid: number) => void;
  /** Keeps a page or answers over a restart, with what was found in them, or nothing any more. */
  readonly draft?: Pick<Drafts<GivenDraft>, "keep" | "safe">;
}

type Rows = readonly CvFileRow[];
type Edit = (files: CvImport) => Promise<Rows> | Rows;

export interface KeptImport {
  /** The import as it stands, opened from what a CV is for, or for itself. */
  readonly open: (from: ImportFor) => Promise<ImportState>;
  /** The import as it stands, for a phone, which opens it from nowhere. */
  readonly look: () => Promise<ImportState>;
  /** How far it is, and whether it has files or is past them. */
  readonly standing: () => { readonly kind: Phase["kind"]; readonly underWay: boolean };
  /** How many changes to its files are under way. */
  readonly opening: () => number;
  readonly lastSaved: () => LastSaved | undefined;
  readonly status: () => ImportStatus;
  /** Hears that Settings changed. What the page says of an AI goes once they name another. */
  readonly settingsSaved: () => void;
  /** What a quit now would lose: a run at work, or a review that is not saved. */
  readonly loses: () => "reading" | "review" | undefined;
  /** The Save under way, if any, which a quit waits for before it asks. */
  readonly settled: () => Promise<void> | undefined;
  /** Ends the run at work, and waits until it and a Save under way have ended. */
  readonly quit: () => Promise<void>;
  /**
   * Goes from a review back to its files, to be read again, or from the files to none. It leaves a
   * review that is being saved, and one the person did not name.
   */
  readonly startOver: (from: StartFrom) => void;
  /** Changes the files, which ends what was read from them. With `keepsEnd` it leaves that to `edit`. */
  readonly change: (edit: Edit, how?: { readonly keepsEnd: true }) => Promise<Rows>;
  /** The import as it stands, for files that the person now picks for it. */
  readonly at: () => number;
  /** Adds the files `names` to import `to`. Once that has moved on they join no other. */
  readonly add: (to: number, names: readonly string[], edit: Edit) => Promise<Rows>;
  readonly list: () => Rows;
  /** Reads the files with `to`, the agent the page names, and with no other. */
  readonly find: (to?: Agent) => Promise<FindResult>;
  /** Reads them for a phone, and none of them once one was added at the computer or `goesTo` says no. */
  readonly findSent: (to: Agent, goesTo: GoesTo) => Promise<FindResult>;
  readonly confirmProvider: () => Promise<FindResult>;
  /** Ends the run at work, which then keeps nothing. What a run already brought stays. */
  readonly stop: () => void;
  readonly keep: (field: ImportField) => void;
  readonly save: (input: ImportSave) => Promise<SaveResult>;
  /** Saves for a phone, and nothing once the review is another than it showed. */
  readonly saveFor: (input: ImportSave, phone: PhoneSave) => Promise<Came>;
  /**
   * Takes the page or the answers of a CV built with the agent in the place of files. False while
   * the AI reads, or a review waits.
   */
  readonly give: (given: GivenText) => boolean;
  /** The page or the answers it holds, if it was given any. */
  readonly given: () => GivenText | undefined;
  /** Takes back what `draft` kept before the app closed. */
  readonly restore: (draft: GivenDraft) => Promise<void>;
}

const FILES: Phase = { kind: "files" };

/** What waits for the person: a question, a failure or the review. Files alone are their own pick. */
const statusIn = ({ kind }: Phase, given: GivenText | undefined): ImportStatus => {
  if (kind === "files") return null;
  if (given !== undefined) return kind === "reading" ? "building" : "build";
  return kind === "reading" ? "reading" : "waits";
};

/** The files and the phase, and each move from one phase to the next, of which the page hears. */
function inHand({ flow, changed }: Pick<KeptOptions, "flow" | "changed">) {
  let files = openCvImport();
  let phase = FILES;
  let id = 1;
  let late: readonly string[] = [];
  const move = (next: Phase) => {
    phase = next;
    changed();
  };
  /** Files dropped before now are too late from here on. */
  const goOn = () => {
    id += 1;
    late = [];
  };
  const backToFiles = () => {
    flow.reset();
    move(FILES);
  };
  const startOver = () => {
    files = openCvImport();
    goOn();
    backToFiles();
  };
  const cameLate = (names: readonly string[]) => {
    late = [...new Set([...late, ...names])];
    changed();
  };
  const now = { files: () => files, phase: () => phase, id: () => id, late: () => late };
  return { ...now, move, goOn, backToFiles, startOver, cameLate, noneLate: () => (late = []) };
}

type InHand = ReturnType<typeof inHand>;

/** The changes to the files, by the import they were made for. */
function changesOf(hand: InHand, changed: () => void) {
  // A run waits for the files of its import still being read, which another visit may have added.
  const adding = new WeakMap<CvImport, Promise<void>>();
  // The import of each change under way, as one set aside meanwhile keeps none of its files.
  const changing: CvImport[] = [];

  const change: KeptImport["change"] = async (edit, how) => {
    const of = hand.files();
    changing.push(of);
    hand.noneLate();
    if (how?.keepsEnd) changed();
    else hand.backToFiles();
    const edited = Promise.resolve(edit(of));
    // The run needs no more than the end of each, and what one came to would stay with the import.
    const over = Promise.allSettled([adding.get(of), edited]).then(() => undefined);
    adding.set(of, over);
    try {
      return await edited;
    } finally {
      changing.splice(changing.indexOf(of), 1);
      if (of === hand.files()) changed();
    }
  };

  const add: KeptImport["add"] = async (to, names, edit) => {
    if (to === hand.id()) return change(edit);
    hand.cameLate(names);
    return hand.files().list();
  };

  return {
    change,
    add,
    /** Ends once every file added to `files` so far has been read. */
    read: (files: CvImport) => adding.get(files),
    opening: () => changing.filter((of) => of === hand.files()).length,
  };
}

/** The runs, and the changes to the files they read. */
function readsOf(hand: InHand, { flow, changed }: Pick<KeptOptions, "flow" | "changed">) {
  const { read, ...changes } = changesOf(hand, changed);
  let reviews = 0;
  // The AI's programs at work, with one the person stopped until it has ended.
  const programs = new Set<Promise<unknown>>();

  const reviewed = (review: ImportReview, values: Iterable<readonly [string, string]>): Phase => {
    reviews += 1;
    const fields = fieldNames(review);
    const kept = new Map([...values].filter(([name]) => fields.has(name)));
    return { kind: "review", id: reviews, fields, values: kept, saveFailed: false };
  };

  const after = (result: FindResult, agent: RunAgent): Phase => {
    if (result.kind === "cancelled") return FILES;
    if (result.kind !== "found") return { kind: "answered", result, agent };
    return reviewed(result.review, []);
  };

  /** Holds `program` as at work until it ends. The page hears when it was one the person stopped. */
  const atWork = async (program: Promise<FindResult>): Promise<FindResult> => {
    programs.add(program);
    try {
      return await program;
    } finally {
      programs.delete(program);
      if (hand.phase().kind === "files") changed();
    }
  };

  /** One run. A Stop, a new file or a new import moves the import on, and then it brings nothing. */
  const run = async (
    find: (files: readonly ReadSource[], agent: RunAgent) => Promise<FindResult>,
  ): Promise<FindResult> => {
    const mine: Phase = { kind: "reading", since: new Date().toISOString() };
    // The one the person pressed for. The run, and the words of its failure, are of this one.
    const agent = flow.agent();
    const files = hand.files();
    // A program still at work ends first, and this run starts after it.
    if (programs.size > 0) flow.reset();
    const before = [...programs];
    hand.goOn();
    hand.move(mine);
    try {
      await Promise.allSettled(before);
      await read(files);
      if (hand.phase() !== mine) return { kind: "cancelled" };
      const result = await atWork(find(files.read(), agent));
      if (hand.phase() !== mine) return { kind: "cancelled" };
      hand.move(after(result, agent));
      return result;
    } catch (error) {
      if (hand.phase() === mine) hand.move({ kind: "failed" });
      throw error;
    }
  };

  return {
    ...changes,
    run,
    reviewed,
    stopping: () => hand.phase().kind === "files" && programs.size > 0,
  };
}

type Reads = ReturnType<typeof readsOf>;

/** The presses that have the agent read the files. */
const findsOf = ({ run }: Reads, flow: ImportFlow) => ({
  find: (to?: Agent) => run((files, agent) => flow.find(files, agent, to)),
  findSent: (to: Agent, goesTo: GoesTo) =>
    run((files, agent) => flow.findSent(files, agent, { to, goesTo })),
  confirmProvider: () => run(flow.confirmProvider),
});

/** Whether the import has files, or is past them. */
const isUnderWay = (hand: InHand, reads: Reads): boolean =>
  reads.opening() > 0 || hand.files().list().length > 0 || hand.phase().kind !== "files";

/** Where a Save leads back to. A search that is gone says so on its own page. */
async function backTo(
  from: ImportFor,
  atWork: KeptOptions["atWork"],
): Promise<Pick<Saved, "application" | "find" | "build">> {
  if (typeof from !== "number") return from ?? {};
  return (await atWork(from)) ? { application: from } : {};
}

/** The files that no CV of `input` is made from. */
function leftOutOf(hand: InHand, { cvs }: ImportSave): string[] {
  const names = new Set(
    hand
      .files()
      .list()
      .map(({ name }) => name),
  );
  for (const { file } of cvs) names.delete(file);
  return [...names];
}

/** Save, and the application or the search it leads back to. */
function savesOf(hand: InHand, reads: Reads, { flow, atWork, changed, built }: KeptOptions) {
  let cameFrom: ImportFor = null;
  let last: { readonly review: number; readonly result: Saved } | undefined;
  let lastSaved: LastSaved | undefined;

  const saveOnce = async (input: ImportSave, phone?: PhoneSave): Promise<Came> => {
    const mine = hand.phase();
    const at = hand.id();
    // A phone's Save has nothing to do with what the computer's page was opened for.
    const from = phone === undefined ? cameFrom : null;
    const leftOut = leftOutOf(hand, input);
    const refuse = () => {
      // A phone hears of its own, and nobody at the computer pressed for that one.
      if (phone !== undefined || mine.kind !== "review" || hand.phase() !== mine) return;
      mine.saveFailed = true;
    };
    try {
      const back = await backTo(from, atWork);
      const unsaid = flow.found()?.notes?.unsaid.length ?? 0;
      const result = await flow.save(input, agreesIn(mine, phone));
      if (result.kind === "changedSince") return result;
      if (result.kind !== "saved") {
        refuse();
        return result;
      }
      if ("build" in back) built?.(result.cvs, unsaid);
      const saved: Saved = { ...result, leftOut, ...back, ...(phone && { phone: true }) };
      if (mine.kind === "review") last = { review: mine.id, result: saved };
      lastSaved = { at, by: phone?.by, cvs: result.cvs };
      if (hand.phase() === mine) {
        cameFrom = null;
        hand.startOver();
      }
      return saved;
    } catch (error) {
      refuse();
      throw error;
    }
  };

  return {
    ...pressesOf(saveOnce, changed),
    last: () => last,
    lastSaved: () => lastSaved,
    /** An import opened for itself, with nothing under way, leads back to nothing. */
    openedFrom: (from: ImportFor) => {
      const underWay = isUnderWay(hand, reads);
      // What the agent builds a CV from leads back to that, whichever page the person came by.
      if (hand.files().read().some(isGiven)) cameFrom = { build: true };
      else if (from !== null || !underWay) cameFrom = from;
    },
  };
}

type Saves = ReturnType<typeof savesOf>;

/** Whether nobody can act on `phase` any more, as the person has just `switched` to another AI. */
function outdated(phase: Phase, flow: ImportFlow, switched: boolean): boolean {
  if (phase.kind !== "answered") return false;
  if (phase.result.kind === "provider") return !flow.asks();
  return switched && phase.result.kind !== "nothing";
}

/** The phase as the page shows it, with the review set beside My profile as it is now. */
async function phaseShown(
  hand: InHand,
  flow: KeptOptions["flow"],
  saving: () => boolean,
): Promise<ImportState["phase"]> {
  const mine = hand.phase();
  if (mine.kind === "answered") {
    const { kind, result, agent } = mine;
    return { kind, result, ran: ranBy(agent) };
  }
  if (mine.kind !== "review") return mine;
  const review = await flow.review();
  // It moved on meanwhile, of which the page hears.
  if (review === undefined || hand.phase() !== mine) return { kind: "files" };
  // My profile can change while the import waits, and the fields of the review with it.
  mine.fields = fieldNames(review);
  const { id, values, saveFailed } = mine;
  const kept = { values: Object.fromEntries(values), saveFailed, saving: saving() };
  return { kind: "review", id, review, ...kept };
}

/** Reads the import for a page or a phone. */
function opensOf(hand: InHand, reads: Reads, saves: Saves, flow: ImportFlow) {
  const look: KeptImport["look"] = async () => {
    const began = hand.phase();
    const phase = await phaseShown(hand, flow, () => saves.settled() !== undefined);
    const last = saves.last();
    const during = began.kind === "review" && began.id === last?.review;
    return {
      id: hand.id(),
      files: hand.files().list(),
      phase,
      opening: reads.opening() > 0,
      stopping: reads.stopping(),
      late: hand.late(),
      saved: last === undefined ? null : { ...last, during },
    };
  };
  const open: KeptImport["open"] = (from) => {
    saves.openedFrom(from);
    return look();
  };
  return { open, look };
}

/** The page or the answers of a CV built with the agent, in the place of files. */
function givesOf(hand: InHand, reads: Reads, saves: Saves, { flow }: KeptOptions) {
  const takes = (given: GivenText) => {
    hand.startOver();
    hand.files().give(given);
    saves.openedFrom({ build: true });
  };
  const held = () => hand.files().read().find(isGiven);
  return {
    given: held,
    give: (given: GivenText) => {
      const { kind } = hand.phase();
      // The person's own files stay, also those nobody read yet.
      const free = held() ? kind !== "review" : !isUnderWay(hand, reads);
      if (!free || kind === "reading" || saves.settled() !== undefined) return false;
      takes(given);
      return true;
    },
    restore: async ({ given, found }: GivenDraft) => {
      takes(given);
      if (found === undefined) return;
      const { proposal, notes, values } = found;
      flow.restore({ proposal, notes, files: [given] });
      const review = await flow.review();
      if (review !== undefined) hand.move(reads.reviewed(review, Object.entries(values)));
    },
  };
}

export function keptImport(given: KeptOptions): KeptImport {
  const { flow } = given;
  const drafts = draftsOf(given);
  // The disk still has all of what comes back, also when that fails or the app closes meanwhile.
  let restoring = false;
  const changed = () => {
    if (!restoring) drafts.write(hand);
    given.changed();
  };
  const options: KeptOptions = { ...given, changed };
  const hand = inHand(options);
  const reads = readsOf(hand, options);
  const saves = savesOf(hand, reads, options);
  const gives = givesOf(hand, reads, saves, options);
  const switched = agentWatch(flow.agent);
  return {
    ...gives,
    restore: async (draft) => {
      restoring = true;
      await gives.restore(draft);
      restoring = false;
    },
    ...opensOf(hand, reads, saves, flow),
    standing: () => ({ kind: hand.phase().kind, underWay: isUnderWay(hand, reads) }),
    opening: reads.opening,
    lastSaved: saves.lastSaved,
    status: () => statusIn(hand.phase(), gives.given()),
    settingsSaved: () => {
      if (outdated(hand.phase(), flow, switched())) hand.backToFiles();
    },
    loses: () => lost(hand, gives.given(), drafts.safe()),
    settled: saves.settled,
    quit: async () => {
      await Promise.all([flow.quit(), saves.settled()]);
    },
    startOver: (from) => {
      const inReview = hand.phase().kind === "review";
      if (saves.settled() !== undefined || inReview !== (from === "review")) return;
      if (!inReview) return hand.startOver();
      hand.noneLate();
      hand.backToFiles();
    },
    change: reads.change,
    at: hand.id,
    add: reads.add,
    list: () => hand.files().list(),
    ...findsOf(reads, flow),
    stop: () => {
      if (hand.phase().kind === "reading") hand.backToFiles();
    },
    keep: ({ review, field, value }) => {
      const phase = hand.phase();
      // The page may still tell of a review that ended meanwhile.
      if (phase.kind !== "review" || phase.id !== review || !phase.fields.has(field)) return;
      phase.values.set(field, value);
      drafts.write(hand);
    },
    save: saves.save,
    saveFor: saves.saveFor,
  };
}
