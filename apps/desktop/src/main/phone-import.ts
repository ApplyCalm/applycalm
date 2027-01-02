// A new CV from a file on a phone (ARCHITECTURE §8). The file joins the one import of the app, whose
// run, review and Save are the computer's own (cv-import-kept.ts). A phone goes on with an import
// alone whose file came from a phone, and each press names the import it is about.
import { createHash, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { CV_FILE_BYTES_MAX } from "@applycalm/core/phone-link/cvs";
import {
  CvImportPress,
  type CvImportPressed,
  type CvImportSaved,
  type CvImportTold,
  type CvReader,
  type ImportNow,
  type NewCvAnswer,
  type PhoneCvImport,
  ReadCvImport,
  SaveCvImport,
} from "@applycalm/core/phone-link/cv-import";
import type { ImportReview } from "@applycalm/core/import-review";
import { Schema } from "effect";
import type { ImportState } from "../shared/import-state.ts";
import { shownAgentOf, startsWithAgent } from "../shared/shown-agent.ts";
import { type Asker, checkStill, Refused } from "./asker.ts";
import { type CvImport, kindOf, mayBeCv, type ReadCvFile } from "./cv-files.ts";
import type { KeptImport } from "./cv-import-kept.ts";
import type { PhoneSave } from "./cv-import-press.ts";
import type { ConfirmedProvider } from "./cv-import-run.ts";
import { readCvText } from "./document-reader.ts";
import type { ToolReading } from "./own-tools.ts";
import { FilePart, inTime } from "./phone-file.ts";
import { confirmedFor, harnessOf, type RunAgent, shownAgent } from "./run-agent.ts";

const { id: _id, mark: _mark, ...part } = FilePart.fields;
const NewCvPart = Schema.Struct(part);

/** What each call takes. */
export const PhoneImportInputs = {
  give: NewCvPart,
  read: ReadCvImport,
  press: CvImportPress,
  save: SaveCvImport,
};
type Input<Call extends keyof typeof PhoneImportInputs> = (typeof PhoneImportInputs)[Call]["Type"];

export interface PhoneImportOptions {
  readonly kept: KeptImport;
  /** The agent that new applications start with, which reads the files of an import. */
  readonly agentOf: () => RunAgent;
  /** What the person set for the AIs' own tools, as it is now. */
  readonly tools: () => Pick<ToolReading, "for">;
  readonly failed: (error: unknown) => void;
}

/** A file is of no CV yet, so it names none as the parts of one for a CV do. */
const NO_CV = { id: "", mark: "" };

type Opened = ReadCvFile | Extract<NewCvAnswer, "tooBig" | "notCv" | "unopened" | "pictures">;

/** The file as the import keeps it, or why it is turned away. It comes from outside this computer, so
 * it is read apart from the app. Its text may be as long as that of the computer's own files. */
async function readSent(name: string, bytes: Uint8Array, over: AbortSignal): Promise<Opened> {
  const kind = kindOf(bytes);
  if (kind === undefined) return "notCv";
  const read = await readCvText(kind, bytes, over);
  if ("text" in read) return { name, kind, bytes, text: read.text, phone: true };
  if (read.reason === "expanded") return "tooBig";
  return read.reason === "noText" ? "pictures" : "unopened";
}

const markOf = (key: string, review: ImportReview, values: Readonly<Record<string, string>>) => {
  const changed = Object.entries(values).toSorted(([one], [other]) => (one < other ? -1 : 1));
  return createHash("sha256")
    .update(JSON.stringify([key, review, changed]))
    .digest("hex");
};

/** Who gets the file from `agent`, whose Codex may send it to `confirmed`. It awaits nothing, so it
 * holds for a run that starts right after. */
function readerWith(
  { tools }: Pick<PhoneImportOptions, "tools">,
  agent: RunAgent,
  confirmed: Awaited<ReturnType<typeof confirmedFor>>,
): CvReader {
  const provider = harnessOf(agent);
  const set = tools().for(agent.account);
  const shown = shownAgentOf(startsWithAgent(shownAgent(agent)));
  const { account, home = null, model } = agent;
  // A provider's file that can't be read stops the run, which then says so.
  const yes = confirmed instanceof Error ? "unread" : (confirmed ?? null);
  const gets = JSON.stringify([shown, account, home, model, yes, set.startMark(provider)]);
  const recipient = createHash("sha256").update(gets).digest("hex");
  return { ...shown, recipient, ...(set.anyTyped(provider) && { own: true }) };
}

/** Who would read the file, or null while that account is gone. */
async function readerOf(
  options: Pick<PhoneImportOptions, "tools">,
  agent: RunAgent,
): Promise<CvReader | null> {
  if (agent.removed) return null;
  const isCodex = harnessOf(agent) === "codex";
  return readerWith(options, agent, isCodex ? await confirmedFor(agent, undefined) : undefined);
}

/** Why the last run brought nothing, or undefined where none ended so. */
function endedIn({ phase }: ImportState) {
  if (phase.kind === "failed") return { why: "failed" };
  if (phase.kind !== "answered") return undefined;
  const { result } = phase;
  if (result.kind !== "refused") return { why: result.kind };
  const { reason: why, resetsAt } = result;
  return { why, ...(resetsAt === undefined ? {} : { resetsAt }) };
}

interface SentFile {
  readonly name: string;
  readonly digest: string;
}

/** A phone's file as the import took it, and the number the import had then. */
interface Taken {
  readonly id: string;
  readonly from: number;
  readonly file: SentFile;
}

/** The phone whose press the import goes by now, and the import it was. */
interface By {
  readonly at: number;
  readonly still: () => boolean;
}

/** Opens a file into `files`, as long as `isStill` says that it has a place there. */
type Opens = (files: CvImport, isStill: () => boolean) => Promise<void>;

/** What a phone has of the import: its file, and whether it may go on with what there is. */
function handOf(kept: KeptImport) {
  const taken: Taken[] = [];
  // A file removed at the computer leaves the import its number for the next one, so the key names
  // the file too. The numbers begin again with each start of the app.
  const none = randomUUID();
  const keyOf = (at: number) => `${taken.findLast(({ from }) => from <= at)?.id ?? none}.${at}`;
  /** The file being opened, and the import it is for. */
  let opening: Pick<Taken, "from" | "file"> | undefined;
  let by: By | undefined;
  const isOpening = (at = kept.at()) => opening?.from === at;
  /** Whether all it has, and all that still comes in, is a phone's. A file added at the computer makes
   * it the computer's own, whose review does not show all it saves. */
  const isOurs = () => {
    const files = kept.list();
    const own = isOpening() ? 1 : 0;
    if (kept.opening() !== own || files.length + own === 0) return false;
    return files.every((file) => file.phone === true);
  };
  const goesBy = (asker: Asker) => {
    by = { at: kept.at(), still: asker.still };
  };
  const isIdle = () => {
    const { kind } = kept.standing();
    return kept.settled() === undefined && kind !== "reading" && kind !== "review";
  };

  return {
    keyOf,
    isOpening,
    isOurs,
    goesBy,
    sent: () => (isOpening() ? opening?.file : taken.at(-1)?.file),
    /** Whether the import `key` is the one there is, of a phone's file, and nothing of it is being saved. */
    stands: (key: string) => key === keyOf(kept.at()) && isOurs() && kept.settled() === undefined,
    /** Whether a phone's file may take the place of what the import has. Of two that come at once the
     * second would join the first. */
    isFree: () => isIdle() && (!kept.standing().underWay || (isOurs() && !isOpening())),
    /** Holds the import for `file` until `opens` has read it. The file before it stays until then. */
    holds: async (file: SentFile, opens: Opens) => {
      const from = kept.at();
      const replaces = kept.list().length > 0;
      opening = { from, file };
      const edit = async (files: CvImport) => {
        try {
          // Someone at the computer can have put the import to another use meanwhile.
          await opens(files, () => kept.at() === from && isOurs() && (!replaces || isIdle()));
        } finally {
          if (opening?.from === from) opening = undefined;
        }
        return files.list();
      };
      // Until then the last run's end stands too, as this file may be turned away.
      await kept.change(edit, { keepsEnd: true });
    },
    /** From here on the import is of `file`, which `asker` sent. */
    isOf: (file: SentFile, asker: Asker) => {
      taken.push({ id: randomUUID(), from: kept.at(), file });
      goesBy(asker);
    },
    /** Whether the phone it goes by is allowed no more. */
    isLost: () => by !== undefined && by.at === kept.at() && !by.still(),
  };
}
type Hand = ReturnType<typeof handOf>;

/** How far the import is, as a phone reads it. */
function nowOf(hand: Hand, state: ImportState, agent: CvReader | null): ImportNow {
  const { id, phase, files, opening, stopping } = state;
  if (files.length === 0 && phase.kind === "files" && !opening) return { kind: "none" };
  const file = hand.sent();
  if (file === undefined || !hand.isOurs()) return { kind: "other" };
  const made = { import: hand.keyOf(id), file };
  if (phase.kind === "reading") return { kind: "reading", ...made, since: phase.since };
  if (phase.kind === "review") {
    const { review, values, saving } = phase;
    const mark = markOf(made.import, review, values);
    return { kind: "review", ...made, review, values, mark, ...(saving && { saving }) };
  }
  const opens = hand.isOpening(id);
  // The last run read the file before the one that opens.
  const ended = opens ? undefined : endedIn(state);
  return {
    kind: "file",
    ...made,
    agent,
    ...(opens && { opening: true }),
    ...(stopping && { stopping: true }),
    ...(ended === undefined ? {} : { ended }),
  };
}

/** The file on its way from a phone. */
function givesOf(hand: Hand, kept: KeptImport) {
  /** Has `read` in the place of the file before it, whose import is over with it. */
  const replacesBy = async (read: ReadCvFile, isOf: () => void) => {
    kept.startOver("files");
    isOf();
    await kept.change((files) => {
      files.keepSent(read);
      return files.list();
    });
  };

  /** Opens the whole file, and takes it into the import, in the place of a phone's file before it. */
  const opens = async (name: string, whole: Uint8Array, asker: Asker): Promise<NewCvAnswer> => {
    const file = { name, digest: createHash("sha256").update(whole).digest("hex") };
    const replaces = kept.list().length > 0;
    const isOf = () => hand.isOf(file, asker);
    if (!replaces) isOf();
    let came: NewCvAnswer = "busy";
    await hand.holds(file, async (files, isStill) => {
      const read = await inTime((over) => readSent(name, whole, over));
      checkStill(asker);
      if (typeof read === "string") {
        came = read;
        return;
      }
      if (!isStill()) return;
      came = "here";
      if (replaces) await replacesBy(read, isOf);
      else files.keepSent(read);
    });
    return came;
  };

  /** Takes one part of the file, and opens it once all of it is here. */
  return async (given: Input<"give">, asker: Asker): Promise<NewCvAnswer> => {
    const { parts } = asker;
    if (parts === undefined) throw new Refused("Only a phone sends a file in parts.");
    checkStill(asker);
    const { from, size, bytes } = given;
    // What can be told from the first part is told then, so no large file is sent for nothing.
    const refuses = size > CV_FILE_BYTES_MAX ? "tooBig" : mayBeCv(bytes) ? undefined : "notCv";
    const answer = hand.isFree() ? (from === 0 ? refuses : undefined) : "busy";
    if (answer !== undefined) {
      parts.drop();
      return answer;
    }
    const whole = parts.take({ ...given, ...NO_CV });
    return typeof whole === "string" ? whole : opens(given.name, whole, asker);
  };
}

/** The presses that go on with the import. */
function pressesOf(options: PhoneImportOptions, hand: Hand) {
  const { kept, agentOf, failed } = options;
  return {
    /** Has the AI the phone names read the file. It answers at once, as a run takes longer than a
     * phone waits for an answer. */
    read: async (given: Input<"read">, asker: Asker): Promise<CvImportPressed> => {
      const agent = agentOf();
      const reader = await readerOf(options, agent);
      // From here on nothing is awaited, so the file goes as it stands now and to this agent.
      checkStill(asker);
      const { kind } = kept.standing();
      const isReady = hand.stands(given.import) && !hand.isOpening() && kind !== "reading";
      if (!isReady || kind === "review") return "changedSince";
      const isSame = isDeepStrictEqual(reader, given.to) && isDeepStrictEqual(agent, agentOf());
      if (!isSame) return "agentChanged";
      const goesTo = (confirmed: ConfirmedProvider | undefined) =>
        isDeepStrictEqual(readerWith(options, agent, confirmed), given.to);
      void kept.findSent(shownAgent(agent), goesTo).catch(failed);
      hand.goesBy(asker);
      return "done";
    },

    /** Ends the run at work, which then keeps nothing. */
    stop: async (given: Input<"press">, asker: Asker): Promise<CvImportPressed> => {
      checkStill(asker);
      if (!hand.stands(given.import) || kept.standing().kind !== "reading") return "changedSince";
      kept.stop();
      return "done";
    },

    /** Removes the file, and what was found in it. */
    drop: async (given: Input<"press">, asker: Asker): Promise<CvImportPressed> => {
      checkStill(asker);
      const isReady = hand.stands(given.import) && !hand.isOpening();
      if (!isReady || kept.standing().kind === "reading") return "changedSince";
      if (kept.standing().kind === "review") kept.startOver("review");
      kept.startOver("files");
      return "done";
    },

    /** Saves what the phone showed, or nothing once the review or My profile is another by then. */
    save: async (given: Input<"save">, asker: Asker): Promise<CvImportSaved> => {
      checkStill(asker);
      // Once another Save is under way, what this phone showed is as good as over.
      if (!hand.stands(given.import) || kept.standing().kind !== "review") return "changedSince";
      // The computer's own page can leave a file's CV out and keep its entries. A phone has the one CV.
      if (given.kept.cvs.length !== 1) throw new Refused("A phone saves the one CV of its file.");
      const agrees: PhoneSave["agrees"] = (review, values) => {
        checkStill(asker);
        return markOf(given.import, review, values) === given.mark;
      };
      const result = await kept.saveFor(given.kept, { by: asker.phone, agrees });
      if (result.kind === "changedSince") return result.kind;
      if (result.kind !== "saved")
        throw new Refused("The Save names what the review did not offer.");
      const [cv] = result.cvs;
      if (cv === undefined) throw new Error("The import of a phone's file made no CV.");
      return { saved: String(cv) };
    },
  };
}

export function phoneImport(options: PhoneImportOptions) {
  const { kept, agentOf } = options;
  const hand = handOf(kept);
  return {
    ...pressesOf(options, hand),
    give: givesOf(hand, kept),

    /** The import as it stands, set beside My profile as that is now. */
    look: async (_: undefined, asker: Asker): Promise<PhoneCvImport> => {
      const agent = await readerOf(options, agentOf());
      const state = await kept.look();
      checkStill(asker);
      const last = kept.lastSaved();
      const now = nowOf(hand, state, agent);
      if (last === undefined) return { now, saved: null };
      const [cv] = last.cvs;
      const here = last.by !== undefined && last.by === asker.phone;
      return {
        now,
        saved: { import: hand.keyOf(last.at), cv: cv === undefined ? null : String(cv), here },
      };
    },

    /** What a phone hears of it with what waits, after `changes` since the app started. */
    told: (changes: number): typeof CvImportTold.Type | undefined => {
      const { kind, underWay } = kept.standing();
      if (!underWay) return undefined;
      const file = hand.sent();
      if (file === undefined || !hand.isOurs()) return { at: changes, kind: "other" };
      const step = kind === "reading" || kind === "review" ? kind : "file";
      return { at: changes, file: file.name, kind: step };
    },

    /** Ends the run of a phone the person allows no more, and drops its file. A review stays for the
     * person to check at the computer. */
    phonesChanged: (): void => {
      // With a file of the computer it is the computer's own.
      if (!hand.isLost() || !hand.isOurs() || kept.standing().kind === "review") return;
      kept.stop();
      kept.startOver("files");
    },
  };
}
