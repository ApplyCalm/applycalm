// The applications of another computer of the person's, which this one opens over the connection a
// phone uses (docs/ARCHITECTURE.md §8): what the page sees of it, and what it may ask.
import { FromWatcher, PictureSaid, ToWatcher } from "@applycalm/core/phone-link/live-tab";
import { BrowserState, JobChanged, NeedsYou } from "@applycalm/core/phone-link/messages";
import { Schema } from "effect";

const { waiting, line, atWork } = NeedsYou.fields;

/** Whether this build can meet another computer at ApplyCalm's own server. A paired one says more. */
const knows = { knowsServer: Schema.optionalKey(Schema.Literal(true)) };

const PairedSchema = Schema.Struct({
  state: Schema.Literal("paired"),
  /** `updatePhone` says that this computer's ApplyCalm is too old for the other one's. */
  connection: Schema.Literals(["calling", "open", "away", "updatePhone", "updateComputer"]),
  /** How often it was connected since the app started, as one connection can end and the next one
   * open between two looks of the page. */
  opened: Schema.Int,
  /** What the other computer calls itself, or its address where it gave no name. */
  name: Schema.optionalKey(Schema.String),
  host: Schema.String,
  /** Left out until it said what waits, since the app started. */
  waiting: Schema.optionalKey(waiting),
  line,
  atWork,
  /** Whether that is from before the connection was lost. */
  old: Schema.Boolean,
  /** Whether this one can meet it at ApplyCalm's own server: it has a key for that, has none yet, or
   * is too old for the server. Left out in a build that knows no server. */
  server: Schema.optionalKey(Schema.Literals(["ready", "notYet", "tooOld"])),
  /** Whether it was last connected that way. */
  throughServer: Schema.optionalKey(Schema.Literal(true)),
});
export type PairedComputer = typeof PairedSchema.Type;

const OtherComputerSchema = Schema.Union([
  Schema.Struct({ state: Schema.Literals(["starting", "unreadable"]) }),
  Schema.Struct({ state: Schema.Literal("alone"), removed: Schema.Boolean, ...knows }),
  Schema.Struct({
    state: Schema.Literal("pairing"),
    digits: Schema.optionalKey(Schema.String),
    ...knows,
  }),
  Schema.Struct({
    ...knows,
    state: Schema.Literal("pairingFailed"),
    why: Schema.Literals([
      "unreachable",
      "wrongComputer",
      "lost",
      "updatePhone",
      "updateComputer",
      "codeRefused",
      "refused",
      "notSaved",
    ]),
  }),
  PairedSchema,
]);
export type OtherComputer = typeof OtherComputerSchema.Type;
export const parseOtherComputer = Schema.decodeUnknownSync(OtherComputerSchema);

/** The text of the code the other computer shows. */
export const PairTextSchema = Schema.String.check(Schema.isMaxLength(4000));
const PairStartSchema = Schema.Literals(["started", "notCode", "own"]);
export type PairStart = typeof PairStartSchema.Type;
export const parsePairStart = Schema.decodeUnknownSync(PairStartSchema);

/** What the page asks of the other computer: what it has a card or a list for, and no more. */
export const AskComputerSchema = Schema.Struct({
  name: Schema.Literals([
    "getJob",
    "listApplications",
    "answerQuestion",
    "answerSite",
    "chooseCv",
    "skipJob",
    "approveCv",
    "askCvChanges",
    "keepCvSwitches",
    "cvPage",
    "tryJobAgain",
    "stopJob",
    "startWaiting",
    "moveApplication",
    "openAskedSite",
    "takeControl",
    "handBack",
    "goBack",
    "goForward",
    "reload",
    "sendHeldForm",
  ]),
  input: Schema.Json,
});
type AskComputer = typeof AskComputerSchema.Type;

const AskedSchema = Schema.Union([
  Schema.Struct({ state: Schema.Literal("done"), value: Schema.optional(Schema.Json) }),
  /** `unknown` is where the connection ended first, so the other computer may have done it. */
  Schema.Struct({ state: Schema.Literals(["refused", "updateComputer", "unknown"]) }),
]);
export type ComputerAnswer = typeof AskedSchema.Type;
export const parseComputerAnswer = Schema.decodeUnknownSync(AskedSchema);
export const parseComputerChange = Schema.decodeUnknownSync(JobChanged);
export type ComputerChange = typeof JobChanged.Type;

/** What the page says of the tab it watches there, and does in it. Each has no answer of its own. */
export const TellComputerSchema = Schema.Union(FromWatcher);
type TellComputer = typeof TellComputerSchema.Type;

const OfTabs = Schema.Union([BrowserState, PictureSaid, ...ToWatcher]);
export const isOfTabs = Schema.is(OfTabs);
/** What the other computer says of its tabs, and on which of its connections (`opened`). */
const TabsSaid = Schema.Struct({ opened: Schema.Int, said: OfTabs });
export type ComputerTabs = typeof TabsSaid.Type;
export const parseComputerTabs = Schema.decodeUnknownSync(TabsSaid);

/** The IPC channels behind `OtherComputerBridge`. */
export const COMPUTER_CHANNELS = {
  get: "computer:get",
  pair: "computer:pair",
  stopPairing: "computer:stop-pairing",
  callAgain: "computer:call-again",
  forget: "computer:forget",
  ask: "computer:ask",
  tell: "computer:tell",
  outdated: "computer:outdated",
  /** To the page: the view is new, one application there changed, and what it says of its tabs. */
  changed: "computer:changed",
  jobChanged: "computer:job-changed",
  tabs: "computer:tabs",
} satisfies Record<string, string>;

/** What the page asks of the main process for the other computer. */
export interface OtherComputerBridge {
  readonly getOtherComputer: () => Promise<OtherComputer>;
  /** Asks the computer whose code `text` is to let this one in. */
  readonly pairComputer: (text: string) => Promise<PairStart>;
  readonly stopPairingComputer: () => Promise<void>;
  /** Calls it again at once, in place of at the next time of its own. */
  readonly callComputerAgain: () => Promise<void>;
  /** Forgets it and the key for it. It fails where that was not taken off the disk. */
  readonly forgetComputer: () => Promise<void>;
  /** Asks it for one thing, once. */
  readonly askComputer: (ask: AskComputer) => Promise<ComputerAnswer>;
  /** Says something of the tab this page watches there, or does it in the tab. */
  readonly tellComputer: (message: TellComputer) => Promise<void>;
  /** It answered what this ApplyCalm cannot read, so this one is too old. */
  readonly computerOutdated: () => Promise<void>;
  readonly onOtherComputer: (listener: () => void) => () => void;
  readonly onComputerJob: (listener: (change: ComputerChange) => void) => () => void;
  /** What it says of its tabs, in its order. The last word of which there are comes again just
   * before each answer of `getOtherComputer`. */
  readonly onComputerTabs: (listener: (said: ComputerTabs) => void) => () => void;
}
