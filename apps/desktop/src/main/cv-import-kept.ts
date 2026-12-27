// The CV import under way, which the main process keeps while the person is on another page
// (ARCHITECTURE §7, step 1): its files, the AI's run, a question or a failure, and the review with
// every change the person made to it. A new file or Start over ends the review. It is in memory
// alone, so a quit loses it, and the app asks first (cv-import-quit.ts).
import { isDeepStrictEqual } from "node:util";
import type { CvFileRow } from "../shared/import.ts";
import { sameFallback } from "../shared/fallback.ts";
import { fieldNames } from "../shared/import-fields.ts";
import type { FindAnswer, FindResult, ImportSave, SaveResult } from "../shared/import-review.ts";
import type { ImportField, ImportState, ImportStatus } from "../shared/import-state.ts";
import type { Agent } from "../shared/job.ts";
import { type CvImport, openCvImport, type ReadCvFile } from "./cv-files.ts";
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
}

type Rows = readonly CvFileRow[];

export interface KeptImport {
  /** The import as it stands, opened from an application that waits for a CV, or for itself. */
  readonly open: (application: number | null) => Promise<ImportState>;
  readonly status: () => ImportStatus;
  /** Hears that Settings changed. What the page says of an AI they no longer name goes. */
  readonly settingsSaved: () => void;
  /** What a quit now would lose: a run at work, or a review that is not saved. */
  readonly loses: () => "reading" | "review" | undefined;
  /** The Save under way, if any, which a quit waits for before it asks. */
  readonly settled: () => Promise<void> | undefined;
  /** Ends the run at work, and waits until it and a Save under way have ended. */
  readonly quit: () => Promise<void>;
  /**
   * Goes from a review back to its files, to be read again, and from the files to none. It leaves
   * a review that is being saved.
   */
  readonly startOver: () => void;
  /** Changes the files, which ends what was read from them. */
  readonly change: (edit: (files: CvImport) => Promise<Rows> | Rows) => Promise<Rows>;
  readonly list: () => Rows;
  /** Reads the files with `to`, the agent the page names, and with no other. */
  readonly find: (to?: Agent) => Promise<FindResult>;
  readonly confirmProvider: () => Promise<FindResult>;
  /** Ends the run at work, which then keeps nothing. What a run already brought stays. */
  readonly stop: () => void;
  readonly keep: (field: ImportField) => void;
  readonly save: (input: ImportSave) => Promise<SaveResult>;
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
  const move = (next: Phase) => {
    phase = next;
    changed();
  };
  const backToFiles = () => {
    flow.reset();
    move(FILES);
  };
  const startOver = () => {
    files = openCvImport();
    backToFiles();
  };
  return { files: () => files, phase: () => phase, move, backToFiles, startOver };
}

type InHand = ReturnType<typeof inHand>;

/** The runs, and the changes to the files they read. */
function readsOf(hand: InHand, { flow, changed }: Pick<KeptOptions, "flow" | "changed">) {
  let reviews = 0;
  // A run waits for the files still being read, which another visit may have added.
  let adding: Promise<unknown> = Promise.resolve();
  // The import of each change under way, as one set aside meanwhile keeps none of its files.
  const changing: CvImport[] = [];

  const after = (result: FindResult, agent: RunAgent): Phase => {
    if (result.kind === "cancelled") return FILES;
    if (result.kind !== "found") return { kind: "answered", result, agent };
    reviews += 1;
    const fields = fieldNames(result.review);
    return { kind: "review", id: reviews, fields, values: new Map(), saveFailed: false };
  };

  /** One run. A Stop, a new file or a new import moves the import on, and then it brings nothing. */
  const run = async (
    find: (read: readonly ReadCvFile[], agent: RunAgent) => Promise<FindResult>,
  ): Promise<FindResult> => {
    const mine: Phase = { kind: "reading", since: new Date().toISOString() };
    // The one the person pressed for. The run, and the words of its failure, are of this one.
    const agent = flow.agent();
    hand.move(mine);
    try {
      await adding;
      if (hand.phase() !== mine) return { kind: "cancelled" };
      const result = await find(hand.files().read(), agent);
      if (hand.phase() !== mine) return { kind: "cancelled" };
      hand.move(after(result, agent));
      return result;
    } catch (error) {
      if (hand.phase() === mine) hand.move({ kind: "failed" });
      throw error;
    }
  };

  const change: KeptImport["change"] = async (edit) => {
    const of = hand.files();
    changing.push(of);
    hand.backToFiles();
    const edited = Promise.resolve(edit(of));
    adding = Promise.allSettled([adding, edited]);
    try {
      return await edited;
    } finally {
      changing.splice(changing.indexOf(of), 1);
      if (of === hand.files()) changed();
    }
  };
  return { run, change, opening: () => changing.includes(hand.files()) };
}

/** Save, and the application it leads back to. */
function savesOf(hand: InHand, { flow, atWork, changed }: KeptOptions) {
  let application: number | undefined;
  let saving: Promise<SaveResult> | undefined;

  const saveOnce = async (input: ImportSave): Promise<SaveResult> => {
    const mine = hand.phase();
    const waiting = application;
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
      const leadsBack = waiting !== undefined && (await atWork(waiting));
      const result = await flow.save(input);
      if (result.kind !== "saved") {
        refuse();
        return result;
      }
      if (hand.phase() === mine) {
        application = undefined;
        hand.startOver();
      }
      const saved = { ...result, leftOut: [...given] };
      return leadsBack ? { ...saved, application: waiting } : saved;
    } catch (error) {
      refuse();
      throw error;
    }
  };

  return {
    settled: () => saving && Promise.allSettled([saving]).then(() => undefined),
    /** An import opened for itself, with nothing under way, has no application waiting. */
    openedFrom: (from: number | null) => {
      const underWay = hand.phase().kind !== "files" || hand.files().list().length > 0;
      if (from !== null) application = from;
      else if (!underWay) application = undefined;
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

/** Whether `phase` is of an AI the person has switched from, so nobody can act on it. */
function outdated(phase: Phase, flow: ImportFlow): boolean {
  if (phase.kind !== "answered") return false;
  if (phase.result.kind === "provider") return !flow.asks();
  if (phase.result.kind === "agentChanged")
    return !sameFallback(phase.result.now, shownAgent(flow.agent()));
  return phase.result.kind === "refused" && !isDeepStrictEqual(phase.agent, flow.agent());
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

export function keptImport(options: KeptOptions): KeptImport {
  const { flow } = options;
  const hand = inHand(options);
  const reads = readsOf(hand, options);
  const saves = savesOf(hand, options);
  return {
    open: async (from) => {
      saves.openedFrom(from);
      const phase = await phaseShown(hand, flow, () => saves.settled() !== undefined);
      return { files: hand.files().list(), phase, opening: reads.opening() };
    },
    status: () => statusIn(hand.phase()),
    settingsSaved: () => {
      if (outdated(hand.phase(), flow)) hand.backToFiles();
    },
    loses: () => {
      const { kind } = hand.phase();
      if (kind === "reading") return "reading";
      return kind === "review" ? "review" : undefined;
    },
    settled: saves.settled,
    quit: async () => {
      await Promise.all([flow.quit(), saves.settled()]);
    },
    startOver: () => {
      if (saves.settled() !== undefined) return;
      if (hand.phase().kind === "review") hand.backToFiles();
      else hand.startOver();
    },
    change: reads.change,
    list: () => hand.files().list(),
    find: (to) => reads.run((read, agent) => flow.find(read, agent, to)),
    confirmProvider: () => reads.run(flow.confirmProvider),
    stop: () => {
      if (hand.phase().kind === "reading") hand.backToFiles();
    },
    keep: ({ review, field, value }) => {
      const phase = hand.phase();
      // The page may still tell of a review that ended meanwhile.
      if (phase.kind === "review" && phase.id === review && phase.fields.has(field))
        phase.values.set(field, value);
    },
    save: saves.save,
  };
}
