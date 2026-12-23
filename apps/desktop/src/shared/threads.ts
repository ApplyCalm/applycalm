// Shared schemas for thread organization (pin, snooze, settle) and cross-application search.
import { Schema } from "effect";
import { ApplicationIdSchema } from "./job.ts";

export const ThreadStateSchema = Schema.Struct({
  applicationId: Schema.String,
  pinned: Schema.Boolean,
  snoozedUntil: Schema.NullOr(Schema.String),
  settledAt: Schema.NullOr(Schema.String),
  /** The job search it is in, or null for none (searches.ts). */
  searchId: Schema.NullOr(Schema.String),
  /** The person's own name for it in the sidebar, or null while it goes by the job's role. */
  name: Schema.NullOr(Schema.String),
});
export type ThreadState = typeof ThreadStateSchema.Type;
export const parseThreadStates = Schema.decodeUnknownSync(Schema.Array(ThreadStateSchema));

export const SEARCH_QUERY_MAX = 200;
export const SearchQuerySchema = Schema.String.check(Schema.isMaxLength(SEARCH_QUERY_MAX));
export const parseMatchedIds = Schema.decodeUnknownSync(Schema.Array(Schema.String));

export const PinInputSchema = Schema.Struct({
  application: ApplicationIdSchema,
  pinned: Schema.Boolean,
});
export type PinInput = typeof PinInputSchema.Type;

export const SettleInputSchema = Schema.Struct({
  application: ApplicationIdSchema,
  settled: Schema.Boolean,
});
export type SettleInput = typeof SettleInputSchema.Type;

const ISO_UTC_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const IsoTimestampSchema = Schema.String.check(Schema.isPattern(ISO_UTC_TIMESTAMP)).check(
  Schema.makeFilter((value) => Number.isFinite(Date.parse(value))),
);

export const SnoozeInputSchema = Schema.Struct({
  application: ApplicationIdSchema,
  until: Schema.NullOr(IsoTimestampSchema),
});
export type SnoozeInput = typeof SnoozeInputSchema.Type;

export const APPLICATION_NAME_MAX = 200;
/** The name for an application in the sidebar. An empty one brings the job's own role back. */
export const RenameInputSchema = Schema.Struct({
  application: ApplicationIdSchema,
  name: Schema.Trim.check(Schema.isMaxLength(APPLICATION_NAME_MAX)),
});
export type RenameInput = typeof RenameInputSchema.Type;

/** The most text one press copies, well over what an agent writes in a message. */
export const COPY_TEXT_MAX = 1_000_000;
export const CopyTextSchema = Schema.String.check(Schema.isMaxLength(COPY_TEXT_MAX));

/** The channels of an application's place in the sidebar, which the app's own list takes in. */
export const THREAD_CHANNELS = {
  listThreadStates: "applications:thread-states",
  setPinned: "applications:pin",
  setSnoozed: "applications:snooze",
  setSettled: "applications:settle",
  undoArchive: "applications:undo-archive",
  renameApplication: "applications:rename",
  copyText: "applications:copy-text",
} as const;

export interface ThreadsBridge {
  /** Pin, snooze, and settle states for applications. */
  readonly listThreadStates: () => Promise<readonly ThreadState[]>;
  /** Pins or unpins an application in the Applications list. */
  readonly setPinned: (input: PinInput) => Promise<void>;
  /** Snoozes an application until an ISO timestamp, or clears snooze when null. */
  readonly setSnoozed: (input: SnoozeInput) => Promise<void>;
  /** Settles an application the person is done with for now, or brings it back. */
  readonly setSettled: (input: SettleInput) => Promise<void>;
  /**
   * Puts an application the person just archived back where it stood. The agent's turn that the
   * archiving stopped stays stopped. Gives false once the person moved the application since.
   */
  readonly undoArchive: (application: string) => Promise<boolean>;
  /** Names an application in the sidebar. Its employer and role stay as the job has them. */
  readonly renameApplication: (input: RenameInput) => Promise<void>;
  /** Copies a message or an application's ID. The page itself may not write to the clipboard. */
  readonly copyText: (text: string) => Promise<void>;
}
