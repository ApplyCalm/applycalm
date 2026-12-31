// How the app reads, moves and asks on this computer, as the person chose it in Settings: T3
// Code's font size, contrast, motion, time format, send key and confirmations. A choice nobody
// made is absent from settings.json, and the app is then as it was before the choices.
import { StepMode } from "@applycalm/core/step-mode";
import { Schema } from "effect";
import { BackgroundChoice } from "./background.ts";
import { TraceSetting } from "./traces.ts";

export const THEMES = ["paper", "slate", "pine", "plum"] as const;
export const TEXT_SIZES = ["standard", "large", "larger"] as const;
export const CONTRASTS = ["standard", "more"] as const;
export const MOTIONS = ["system", "less"] as const;
export const TIME_FORMATS = ["language", "12", "24"] as const;
export const SEND_KEYS = ["enter", "modEnterForLines", "modEnter"] as const;
/** What a message does while the agent works: go into its turn, or wait for the next one. */
export const WHILE_WORKING = ["now", "queue"] as const;
/** How many applications the agent may work on side by side. */
export const AGENTS_AT_ONCE = [1, 2, 3, 4, 5] as const;
/** The days after an application was sent on which the person hears to follow up. 0 is never. */
export const FOLLOW_UP_DAYS = [0, 7, 14, 21] as const;
/** What a screen reader hears of the open application by itself, as T3 Code's setting. */
export const ANNOUNCEMENTS = ["status", "messages", "everything"] as const;

export const choiceFields = {
  theme: Schema.optionalKey(Schema.Literals(THEMES)),
  textSize: Schema.optionalKey(Schema.Literals(TEXT_SIZES)),
  contrast: Schema.optionalKey(Schema.Literals(CONTRASTS)),
  motion: Schema.optionalKey(Schema.Literals(MOTIONS)),
  timeFormat: Schema.optionalKey(Schema.Literals(TIME_FORMATS)),
  sendKey: Schema.optionalKey(Schema.Literals(SEND_KEYS)),
  whileWorking: Schema.optionalKey(Schema.Literals(WHILE_WORKING)),
  announcements: Schema.optionalKey(Schema.Literals(ANNOUNCEMENTS)),
  askBeforeArchive: Schema.optionalKey(Schema.Boolean),
  askBeforeForget: Schema.optionalKey(Schema.Boolean),
  agentsAtOnce: Schema.optionalKey(Schema.Literals(AGENTS_AT_ONCE)),
  followUpAfterDays: Schema.optionalKey(Schema.Literals(FOLLOW_UP_DAYS)),
  /** The mode of an application the person picked none for. */
  stepMode: Schema.optionalKey(StepMode),
  /** Whether the agent may look at the person's other applications (ARCHITECTURE §3.6). */
  looksAtOthers: Schema.optionalKey(Schema.Boolean),
  /** Whether pictures of the tab are kept as the agent works in it (T3_FEATURES §7). */
  recordTab: Schema.optionalKey(Schema.Boolean),
  /** Whether a small view of the tab floats over the other pages as the agent works in it. */
  floatTab: Schema.optionalKey(Schema.Boolean),
  /** When the work nobody waits for runs (ARCHITECTURE §6.5). */
  background: Schema.optionalKey(BackgroundChoice),
  /** Whether ApplyCalm asks which version of each AI tool is the newest. */
  toolVersions: Schema.optionalKey(Schema.Boolean),
  /** Whether the app goes on after the person closed its window (ARCHITECTURE §8). */
  runsWithoutWindow: Schema.optionalKey(Schema.Boolean),
  /** Whether ApplyCalm's own server gets the counts of each day of use (ARCHITECTURE §9). */
  countsUse: Schema.optionalKey(Schema.Boolean),
  /** Where a developer's own collector takes traces (ARCHITECTURE §9). */
  traceAddress: Schema.optionalKey(TraceSetting),
};

const Made = Schema.Struct(choiceFields);
type MadeChoices = typeof Made.Type;
/** Each choice, with its default where the person made none. */
export type Choices = Required<MadeChoices>;

export const DEFAULT_CHOICES: Choices = {
  theme: "paper",
  textSize: "standard",
  contrast: "standard",
  motion: "system",
  timeFormat: "language",
  sendKey: "enter",
  whileWorking: "now",
  announcements: "status",
  askBeforeArchive: true,
  askBeforeForget: true,
  agentsAtOnce: 2,
  followUpAfterDays: 7,
  stepMode: "fill",
  looksAtOthers: false,
  recordTab: false,
  floatTab: true,
  background: "balanced",
  toolVersions: true,
  runsWithoutWindow: false,
  countsUse: false,
  traceAddress: "",
};

/** The choices among `settings`, and nothing else of them. */
export const madeChoices: (settings: unknown) => MadeChoices = Schema.decodeUnknownSync(Made);

export const choicesOf = (settings: unknown): Choices => ({
  ...DEFAULT_CHOICES,
  ...madeChoices(settings),
});
