// What the page asks about a form whose page is gone beside opening and filling it: its site once
// more, and that one sent did not arrive.
import { Schema } from "effect";
import { ApplicationIdSchema } from "./job.ts";

export const FORM_CHANNELS = {
  askSiteAgain: "job:ask-site-again",
  notArrived: "job:not-arrived",
} as const;

/** The press that found the yes to the site taken back, which goes on once the person gives it. */
const FormWaySchema = Schema.Literals(["openForm", "fillAgain"]);
export type FormWay = typeof FormWaySchema.Type;
export const AskAgainSchema = Schema.Struct({
  application: ApplicationIdSchema,
  way: Schema.optionalKey(FormWaySchema),
});

/** What came of asking about the site again, as core's site-again.ts says. */
const AskedAgainSchema = Schema.Literals(["asked", "confirmed", "notNow"]);
export type AskedAgain = typeof AskedAgainSchema.Type;
export const parseAskedAgain = Schema.decodeUnknownSync(AskedAgainSchema);

export interface FormAsks {
  /** Asks again about the form's site, whose yes the person took back. `way` goes on after it. */
  readonly askSiteAgain: (application: string, way?: FormWay) => Promise<AskedAgain>;
  /** Keeps the person's word that the form they may have sent did not arrive. */
  readonly notArrived: (application: string) => Promise<void>;
}
