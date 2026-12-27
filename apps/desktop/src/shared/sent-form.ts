// What the feed says of a form sent in the tab: one held for Send it, and one the person sent
// themselves (ARCHITECTURE §4.4 and §4.7).
import { Schema } from "effect";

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
};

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
  /** The person had the agent fill again a form whose page was gone (core's fill.ts). */
  Schema.Struct({ kind: Schema.Literal("formGone"), ...at }),
  /** The person sent a form on `site` that may have been the application. */
  Schema.Struct({ kind: Schema.Literal("maybeSent"), site: Schema.String, ...at }),
]);
