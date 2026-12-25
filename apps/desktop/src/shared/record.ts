// The record of an application, beside the Applications list, and the person's move of one to
// another status (PRD, Journey B step 9; DESIGN.md, The record of an application). The main process
// checks each input with these schemas (rule 26), and the preload each answer.
import { Schema } from "effect";
import { ListedApplicationSchema, StatusSchema } from "./applications.ts";
import { FamilySchema } from "./forks.ts";
import { WorkerSchema } from "./helpers.ts";
import { ApplicationIdSchema } from "./job.ts";

/** Only Archive uses fromRow so a failed save can name the job in the sidebar. */
export const MoveSchema = Schema.Struct({
  application: ApplicationIdSchema,
  status: StatusSchema,
  fromRow: Schema.optionalKey(Schema.Literal(true)),
});
export type Move = typeof MoveSchema.Type;

/** What the record shows beside the application's row. Each part is empty when it has none. */
export const RecordSchema = Schema.Struct({
  application: ListedApplicationSchema,
  /** When the job was saved, which Activity lists first. */
  savedAt: Schema.String,
  /** The employer's site the person confirmed. */
  site: Schema.NullOr(Schema.String),
  /** The CV sent: the person's CV it came from, by id and name, and its file. */
  cv: Schema.NullOr(Schema.Struct({ id: Schema.String, name: Schema.String, file: Schema.String })),
  answers: Schema.Array(Schema.Struct({ question: Schema.String, answer: Schema.String })),
  job: Schema.NullOr(
    Schema.Struct({ language: Schema.Literals(["en", "ar"]), text: Schema.Array(Schema.String) }),
  ),
  /**
   * Each status the person chose, the first first, and Applied where the application moved there by
   * itself, with the site that said it arrived.
   */
  moves: Schema.Array(
    Schema.Struct({
      status: StatusSchema,
      at: Schema.String,
      site: Schema.optionalKey(Schema.String),
    }),
  ),
  /** Each agent that worked on it with the helpers it asked, or none where none asked a helper. */
  workers: Schema.Array(WorkerSchema),
  /** The applications for the same job, once one of them is a fork. */
  family: Schema.optionalKey(FamilySchema),
  /** How long the person was active in it, in milliseconds. */
  activeMs: Schema.Int,
});
export type KeptRecord = typeof RecordSchema.Type;

export const parseRecord = Schema.decodeUnknownSync(RecordSchema);
