// The CV import under way, which the main process keeps while the person is on another page
// (ARCHITECTURE §7, step 1): its files, the AI's run, a question or a failure, and the review with
// every change the person made to it. A new file or Start over ends the review. It is in memory
// alone, so a quit loses it, and the app asks first (cv-import-quit.ts).
import type { CvFileRow } from "../shared/import.ts";
import { sameFallback } from "../shared/fallback.ts";
import { fieldNames } from "../shared/import-fields.ts";
import type {
  FindAnswer,
  FindResult,
  ImportReview,
  ImportSave,
  Saved,
  SaveResult,
} from "../shared/import-review.ts";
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
import type { GivenDraft } from "./cv-given-draft.ts";
import type { ImportFlow } from "./cv-import-flow.ts";
import { ranBy, type RunAgent, shownAgent } from "./run-agent.ts";

type Phase =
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

interface KeptOptions {
  readonly flow: ImportFlow;
  /** Whether the application still waits for its CV. */
  readonly atWork: (application: number) => Promise<boolean>;
  /** Tells the page that the import moved on. */
  readonly changed: () => void;
  /** Hears the CVs of a Save that a CV built with the agent goes on from. */
  readonly built?: (cvs: readonly number[]) => void;
  /** Keeps a page or answers over a restart, with what was found in them, or nothing any more. */
  readonly draft?: (draft: GivenDraft | undefined) => void;
}

type Rows = readonly CvFileRow[];
type Edit = (files: CvImport) => Promise<Rows> | Rows;

export interface KeptImport {
  /** The import as it stands, opened from what a CV is for, or for itself. */
  readonly open: (from: ImportFor) => Promise<ImportState>;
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
  /** Changes the files, which ends what was read from them. */
  readonly change: (edit: Edit) => Promise<Rows>;
  /** The import as it stands, for files that the person now picks for it. */
  readonly at: () => number;
  /** Adds the files `names` to import `to`. Once that has moved on they join no other. */
  readonly add: (to: number, names: readonly string[], edit: Edit) => Promise<Rows>;
  readonly list: () => Rows;
  /** Reads the files with `to`, the agent the page names, and with no other. */
  readonly find: (to?: Agent) => Promise<FindResult>;
  readonly confirmProvider: () => Promise<FindResult>;
  /** Ends the run at work, which then keeps nothing. What a run already brought stays. */
  readonly stop: () => void;
  readonly keep: (field: ImportField) => void;
  readonly save: (input: ImportSave) => Promise<SaveResult>;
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
const statusIn = ({ kind }: Phase): ImportStatus => {
  if (kind === "files") return null;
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
  const adding = new WeakMap<CvImport, Promise<unknown>>();
  // The import of each change under way, as one set aside meanwhile keeps none of its files.
  const changing: CvImport[] = [];

  const change: KeptImport["change"] = async (edit) => {
    const of = hand.files();
    changing.push(of);
    hand.noneLate();
    hand.backToFiles();
    const edited = Promise.resolve(edit(of));
    adding.set(of, Promise.allSettled([adding.get(of), edited]));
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
    opening: () => changing.includes(hand.files()),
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

/** Whether the import has files, or is past them. */
const isUnderWay = (hand: InHand, reads: Reads): boolean =>
  reads.opening() || hand.files().list().length > 0 || hand.phase().kind !== "files";

/** Where a Save leads back to. A search that is gone says so on its own page. */
async function backTo(
  from: ImportFor,
  atWork: KeptOptions["atWork"],
): Promise<Pick<Saved, "application" | "find" | "build">> {
  if (typeof from !== "number") return from ?? {};
  return (await atWork(from)) ? { application: from } : {};
}

/** Save, and the application or the search it leads back to. */
function savesOf(hand: InHand, reads: Reads, { flow, atWork, changed, built }: KeptOptions) {
  let cameFrom: ImportFor = null;
  let saving: Promise<SaveResult> | undefined;
  let last: { readonly review: number; readonly result: Saved } | undefined;

  const saveOnce = async (input: ImportSave): Promise<SaveResult> => {
    const mine = hand.phase();
    const from = cameFrom;
    const given = new Set(
      hand
        .files()
        .list()
        .map(({ name }) => name),
    );
    for (const { file } of input.cvs) given.delete(file);
    const refuse = () => {
      if (mine.kind !== "review" || hand.phase() !== mine) return;
      mine.saveFailed = true;
    };
    try {
      const back = await backTo(from, atWork);
      const result = await flow.save(input);
      if (result.kind !== "saved") {
        refuse();
        return result;
      }
      if ("build" in back) built?.(result.cvs);
      const saved: Saved = { ...result, leftOut: [...given], ...back };
      if (mine.kind === "review") last = { review: mine.id, result: saved };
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
    last: () => last,
    settled: () => saving && Promise.allSettled([saving]).then(() => undefined),
    /** An import opened for itself, with nothing under way, leads back to nothing. */
    openedFrom: (from: ImportFor) => {
      const underWay = isUnderWay(hand, reads);
      // What the agent builds a CV from leads back to that, whichever page the person came by.
      if (hand.files().read().some(isGiven)) cameFrom = { build: true };
      else if (from !== null || !underWay) cameFrom = from;
    },
    save: (input: ImportSave) => {
      // A second press, as after coming back while the first one saves, joins it.
      saving ??= saveOnce(input).finally(() => {
        saving = undefined;
        changed();
      });
      return saving;
    },
  };
}

type Saves = ReturnType<typeof savesOf>;

/** Tells at each save of the settings whether they name another AI than before it. */
function agentWatch(flow: ImportFlow): () => boolean {
  let before = shownAgent(flow.agent());
  return () => {
    const now = shownAgent(flow.agent());
    const switched = !sameFallback(before, now);
    before = now;
    return switched;
  };
}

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

/** Reads the import for a page. */
function opensOf(hand: InHand, reads: Reads, saves: Saves, flow: ImportFlow): KeptImport["open"] {
  return async (from) => {
    const began = hand.phase();
    saves.openedFrom(from);
    const phase = await phaseShown(hand, flow, () => saves.settled() !== undefined);
    const last = saves.last();
    const during = began.kind === "review" && began.id === last?.review;
    return {
      id: hand.id(),
      files: hand.files().list(),
      phase,
      opening: reads.opening(),
      stopping: reads.stopping(),
      late: hand.late(),
      saved: last === undefined ? null : { ...last, during },
    };
  };
}

/** What a restart brings back of the page or the answers `hand` holds, or nothing of files. */
function draftIn(hand: InHand, flow: ImportFlow): GivenDraft | undefined {
  const given = hand.files().read().find(isGiven);
  if (given === undefined) return undefined;
  const phase = hand.phase();
  const found = phase.kind === "review" ? flow.found() : undefined;
  if (phase.kind !== "review" || found === undefined) return { given };
  const { proposal, unsaid = [] } = found;
  return { given, found: { proposal, unsaid, values: Object.fromEntries(phase.values) } };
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
      const free = (kind === "files" && !reads.opening()) || (held() && kind !== "review");
      if (!free || kind === "reading" || saves.settled() !== undefined) return false;
      takes(given);
      return true;
    },
    restore: async ({ given, found }: GivenDraft) => {
      takes(given);
      if (found === undefined) return;
      const { proposal, unsaid, values } = found;
      flow.restore({ proposal, unsaid, files: [given] });
      const review = await flow.review();
      if (review !== undefined) hand.move(reads.reviewed(review, Object.entries(values)));
    },
  };
}

/** Tells `keep` what a restart brings back, and nothing of an import that never had any. */
function draftsOf({ draft: keep, flow }: KeptOptions) {
  let drafted = false;
  return (hand: InHand) => {
    const draft = draftIn(hand, flow);
    if (draft !== undefined || drafted) keep?.(draft);
    drafted = draft !== undefined;
  };
}

/** What a quit now would lose. What a CV is built from with the agent is there after a restart. */
function lost(hand: InHand, given: GivenText | undefined): "reading" | "review" | undefined {
  const { kind } = hand.phase();
  if (given !== undefined || (kind !== "reading" && kind !== "review")) return undefined;
  return kind;
}

export function keptImport(given: KeptOptions): KeptImport {
  const { flow } = given;
  const drafts = draftsOf(given);
  const changed = () => {
    drafts(hand);
    given.changed();
  };
  const options: KeptOptions = { ...given, changed };
  const hand = inHand(options);
  const reads = readsOf(hand, options);
  const saves = savesOf(hand, reads, options);
  const gives = givesOf(hand, reads, saves, options);
  const switched = agentWatch(flow);
  return {
    ...gives,
    open: opensOf(hand, reads, saves, flow),
    status: () => statusIn(hand.phase()),
    settingsSaved: () => {
      if (outdated(hand.phase(), flow, switched())) hand.backToFiles();
    },
    loses: () => lost(hand, gives.given()),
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
    find: (to) => reads.run((read, agent) => flow.find(read, agent, to)),
    confirmProvider: () => reads.run(flow.confirmProvider),
    stop: () => {
      if (hand.phase().kind === "reading") hand.backToFiles();
    },
    keep: ({ review, field, value }) => {
      const phase = hand.phase();
      // The page may still tell of a review that ended meanwhile.
      if (phase.kind !== "review" || phase.id !== review || !phase.fields.has(field)) return;
      phase.values.set(field, value);
      drafts(hand);
    },
    save: saves.save,
  };
}
