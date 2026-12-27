// What the feed says of a form sent in the tab: one held for Send it, and one the person sent
// themselves (ARCHITECTURE §4.4 and §4.7).
import { Schema } from "effect";
import type { FormAsks } from "./form-asks.ts";

const at = { at: Schema.String };

/** What the application's page knows of the forms handed over as ready. */
export const readyFormFields = {
  /**
   * Where each picture the app kept of a form handed over as ready is: its run, and how many
   * handoffs came before it in the run.
   */
  formPictures: Schema.Array(Schema.Struct({ run: Schema.Int, handoff: Schema.Int })),
  /**
   * The browser holds the page of the last one no more, as after the app closed, so what was filled
   * there is gone.
   */
  formGone: Schema.optionalKey(Schema.Literal(true)),
  /** Its page is open again, where the person or a fill that stopped may have typed. */
  formOpen: Schema.optionalKey(Schema.Literal(true)),
  /** The person took back their yes to its site, so nothing opens there until they give it again. */
  siteTaken: Schema.optionalKey(Schema.Literal(true)),
};

/**
 * What a press on a form that is gone did: opened or filled it, or left it to what overtook the
 * press, or failed, or found that the person took back their yes to the site, or that another
 * application for the job was sent since.
 */
const FormPressSchema = Schema.Literals(["done", "failed", "notConfirmed", "otherSent"]);
export type FormPress = typeof FormPressSchema.Type;
export const parseFormPress = Schema.decodeUnknownSync(FormPressSchema);

/** What a press on the job's page did, as one on a form's page. */
const JobPagePressSchema = Schema.Literals(["done", "failed", "notPublic"]);
export type JobPagePress = typeof JobPagePressSchema.Type;
export const parseJobPagePress = Schema.decodeUnknownSync(JobPagePressSchema);

/** What the page asks of an application's form. */
export interface FormCalls extends FormAsks {
  /**
   * Shows the first tab, the form the agent filled for `application`, and moves the keys into its
   * page. Gives false, and shows nothing, when that tab holds no page of `application` now.
   */
  readonly reviewForm: (application: string) => Promise<boolean>;
  /**
   * Opens the page of `application`'s form again once the browser holds it no more, with nothing
   * filled in.
   */
  readonly openForm: (application: string) => Promise<FormPress>;
  /** Opens the page of the job of `application` in the tab on show, when it is on the public web. */
  readonly openJobPage: (application: string) => Promise<JobPagePress>;
  /**
   * Has the agent open and fill again a form whose page is gone, as Hand back does. It fails when no
   * fill is due, as once a form may have been sent.
   */
  readonly fillAgain: (application: string) => Promise<FormPress>;
}

export const FormEventSchema = Schema.Union([
  /**
   * A form a page in the tab sent with no press of the person's, which ApplyCalm held for Send it:
   * its id, the id of its tab, and the site it goes to (ARCHITECTURE §4.4).
   */
  Schema.Struct({
    kind: Schema.Literal("held"),
    form: Schema.String,
    site: Schema.String,
    ...at,
  }),
  /** The held form `form` reached its site after Send it, had no answer from it, or ended unsent. */
  Schema.Struct({
    kind: Schema.Literal("heldEnded"),
    form: Schema.String,
    sent: Schema.Boolean,
    /** Send it let the form go, and its site gave no answer. */
    noAnswer: Schema.optionalKey(Schema.Literal(true)),
    ...at,
  }),
  /**
   * Send it let the held form `form` go, noted before it went, so a form whose site had not answered
   * when the app quit says it had no answer.
   */
  Schema.Struct({
    kind: Schema.Literal("heldLetGo"),
    form: Schema.String,
    /** The form was found to be no application since. */
    notApplication: Schema.optionalKey(Schema.Literal(true)),
    ...at,
  }),
  /** The site said the application the person sent arrived, so it moved to Applied by itself. */
  Schema.Struct({
    kind: Schema.Literal("applied"),
    site: Schema.String,
    from: Schema.Literals(["in_progress", "needs_you", "ready"]),
    ...at,
  }),
  /** The page of a form filled before was gone as it was to be filled again (core's fill.ts). */
  Schema.Struct({ kind: Schema.Literal("formGone"), ...at }),
  /** The page of a form that waited as ready closed with the app. */
  Schema.Struct({ kind: Schema.Literal("pageClosed"), ...at }),
  /** The person sent a form on `site` that may have been the application. */
  Schema.Struct({
    kind: Schema.Literal("maybeSent"),
    site: Schema.String,
    /** They said since that it did not arrive. */
    notArrived: Schema.optionalKey(Schema.Literal(true)),
    ...at,
  }),
]);
