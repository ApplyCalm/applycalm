// The applications kept for one job, one forked from another to try a different CV, as the page
// shows them (docs/T3_FEATURES.md §2), and what the page asks of them.
import { Schema } from "effect";
import { ListedApplicationSchema, StatusSchema } from "./applications.ts";

export const FORK_CHANNELS = {
  forkApplication: "job:fork",
  goOnPast: "job:go-on-past",
  chooseAnotherCv: "job:choose-another-cv",
  bringCvBack: "job:bring-cv-back",
  keepOwnCv: "job:keep-own-cv",
} as const;

/** Whether an application was sent, or its person sent a form that may have been it. */
const SentSchema = Schema.Literals(["maybe", "sent"]);

/** One application of the family, by the name its person gave it, or else its job's role. */
const MemberSchema = Schema.Struct({
  id: ListedApplicationSchema.fields.id,
  /** Null until the agent reads the job. */
  name: Schema.NullOr(Schema.String),
  company: Schema.NullOr(Schema.String),
  status: StatusSchema,
  /** The CV chosen for it, by its name, once one is. */
  cv: Schema.NullOr(Schema.String),
  sent: Schema.NullOr(SentSchema),
  /** The one it is a fork of, or null for the first one and once that one is deleted. */
  cameFrom: Schema.NullOr(ListedApplicationSchema.fields.id),
  addedAt: Schema.String,
  /** It began as a fork, also of one that was deleted since. */
  fork: Schema.optionalKey(Schema.Literal(true)),
});
export type FamilyMember = typeof MemberSchema.Type;

/** What the person reads before the application goes on: others sent, or its form not asked for. */
const NoticeSchema = Schema.Struct({
  /** Each other that was sent, by its id, or null for one its person deleted. */
  sent: Schema.Array(
    Schema.Struct({ id: Schema.NullOr(ListedApplicationSchema.fields.id), state: SentSchema }),
  ),
  /** Whether its CV is approved, and its agent opens the form once the person asks. */
  form: Schema.Boolean,
  /** Tells whether the person answers what still holds (fork-hold.ts). */
  key: Schema.String,
});
export type ForkNotice = typeof NoticeSchema.Type;

/** Why a CV can't go back, as `NoBringBack` in core's bring-back.ts names it. */
export const NoBringBackSchema = Schema.Literals(["sent", "archived", "closed", "working", "form"]);
export type NoBringBack = typeof NoBringBackSchema.Type;

/** The copy that changes to a CV came from, by its number, and those off now (run-events.ts). */
export const BroughtSchema = Schema.Struct({
  fork: Schema.Int,
  off: Schema.optionalKey(Schema.Array(Schema.Int)),
});

/** What the Workspace shows of an application's family. The record shows its members alone. */
export const FamilySchema = Schema.Struct({
  /** The applications for the job, itself among them, the first first. */
  members: Schema.Array(MemberSchema),
  /** Whether it is a fork, also of one that was deleted since. */
  fork: Schema.Boolean,
  notice: Schema.optionalKey(NoticeSchema),
  /** The application its tailored CV can go back to, and why not now, if so. */
  bringBack: Schema.optionalKey(
    Schema.Struct({
      to: ListedApplicationSchema.fields.id,
      refused: Schema.optionalKey(NoBringBackSchema),
    }),
  ),
  /** Its changes wait, and the person may start from another CV in their place. */
  chooseAnother: Schema.optionalKey(Schema.Literal(true)),
  /** The changes that wait came from this fork, by its id. */
  brought: Schema.optionalKey(Schema.Struct({ from: ListedApplicationSchema.fields.id })),
  /**
   * The CV is tailored here and in the application `with`, whose version is as `state` says: made,
   * not yet, or the same as this one.
   */
  compare: Schema.optionalKey(
    Schema.Struct({
      with: ListedApplicationSchema.fields.id,
      state: Schema.Literals(["ready", "same", "making", "waiting"]),
      /** The person made the copy by itself, so no press asked two models for the two. */
      plain: Schema.optionalKey(Schema.Literal(true)),
      /** The application whose version the person kept, once they kept one. */
      kept: Schema.optionalKey(ListedApplicationSchema.fields.id),
    }),
  ),
});
export type Family = typeof FamilySchema.Type;

/** What the CV card tells the person before two models tailor the CV (shared/two-models.ts). */
export const TwoModelsOfferSchema = Schema.Struct({
  /** The form the agent of the copy would fill, or null where it fills none. */
  site: Schema.NullOr(
    Schema.Struct({
      address: Schema.String,
      /** It is a job board's own form. */
      board: Schema.Boolean,
      /** It is on Ashby, as on a site card (main/ashby-form.ts). */
      ashby: Schema.optionalKey(Schema.Literal(true)),
    }),
  ),
});
export type TwoModelsSite = NonNullable<typeof TwoModelsOfferSchema.Type.site>;

export const GoOnPastSchema = Schema.Struct({
  application: Schema.String.check(Schema.isPattern(/^[1-9]\d*$/)),
  key: Schema.String.check(Schema.isMaxLength(10_000)),
});
export type GoOnPast = typeof GoOnPastSchema.Type;

export const parseMade = Schema.decodeUnknownSync(ListedApplicationSchema.fields.id);
export const parseOrigin = Schema.decodeUnknownSync(
  Schema.NullOr(ListedApplicationSchema.fields.id),
);

/** The forks' part of what the preload script gives the page. */
export interface ForkCalls {
  /** Forks `application`, and gives the fork's id. */
  readonly forkApplication: (application: string) => Promise<string>;
  /** Goes on with the application past the notice of the key `key`. */
  readonly goOnPast: (ask: GoOnPast) => Promise<void>;
  /** Puts the CV card of a fork before the person again. */
  readonly chooseAnotherCv: (application: string) => Promise<void>;
  /** Gives the id of the application the CV went back to, or null when it can't go there now. */
  readonly bringCvBack: (fork: string) => Promise<string | null>;
  /** Takes the CV brought to `application` out again. */
  readonly keepOwnCv: (application: string) => Promise<void>;
}
