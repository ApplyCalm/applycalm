// The short view of one application, as `getJob` answers a phone: what its cards show and what the
// answer to each card has to name. It is apart from the desktop's own view, so that one can change
// without breaking a phone.
import { Schema } from "effect";
import { NeedKind } from "./messages.ts";

const Texts = Schema.Array(Schema.String);

const Question = Schema.Struct({
  /** Which question an answer is to. */
  number: Schema.Int,
  question: Schema.String,
  draft: Schema.String,
  /** Whether the answer can be saved for later applications. */
  saveable: Schema.Boolean,
  /** The person answers it with Yes or No alone. */
  yesNo: Schema.optionalKey(Schema.Literal(true)),
  /** The saved answer the draft translates. */
  original: Schema.optionalKey(Schema.Struct({ text: Schema.String, language: Schema.String })),
  /** The form's own options for the field. */
  options: Schema.optionalKey(Texts),
});

const Site = Schema.Struct({
  address: Schema.String,
  domain: Schema.String,
  /** When the agent asked, which the answer repeats, so a late one answers no later question. */
  asked: Schema.String,
  /** The form is a job board's own. */
  board: Schema.optionalKey(Schema.Literal(true)),
  /** The address is a frame's inside the form's page, on another site. */
  framed: Schema.optionalKey(Schema.Literal(true)),
  /** The form is on Ashby, which saves each answer before Submit. */
  ashby: Schema.optionalKey(Schema.Literal(true)),
});

const Cv = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  language: Schema.String,
  title: Schema.String,
});

const Fit = Schema.Struct({
  /** The CV the agent proposes, by its id. */
  proposed: Schema.String,
  reasons: Texts,
  strengths: Texts,
  gaps: Texts,
  /** The language to apply in, which the choice repeats or changes. */
  language: Schema.String,
  /** The person's CVs, the one used last first. */
  cvs: Schema.Array(Cv),
});

const ChangedLine = Schema.Struct({
  text: Schema.String,
  /** The line a rewriting change replaced. */
  was: Schema.optionalKey(Schema.String),
  change: Schema.Struct({
    kind: Schema.optionalKey(Schema.Literals(["added", "removed", "rewritten"])),
    /** The change's place in the list, by which the person keeps it or turns it off. */
    index: Schema.Int,
    /** The names of the profile entries the change draws on. */
    sources: Texts,
  }),
});

const CvChanges = Schema.Struct({
  /** What the person read, which an approval names, so a CV that changed since is not approved. */
  revision: Schema.String,
  language: Schema.String,
  /** The lines that change, under the headings they have in the CV. None when no line does. */
  sections: Schema.Array(
    Schema.Struct({ heading: Schema.String, lines: Schema.Array(ChangedLine) }),
  ),
  /** The places of the changes that are off. */
  off: Schema.Array(Schema.Int),
});

export const PhoneJob = Schema.Struct({
  application: Schema.String,
  /** Null until the agent reads the job. */
  company: Schema.NullOr(Schema.String),
  role: Schema.NullOr(Schema.String),
  /** What it waits on the person for, as the "Needs you" list names it. */
  waits: Schema.NullOr(NeedKind),
  /** No call of a phone answers what waits, as the "Needs you" list says. */
  onComputer: Schema.optionalKey(Schema.Literal(true)),
  /** Whether the agent works on it now, or is about to. */
  busy: Schema.Boolean,
  /**
   * The turn at work, which Stop names, so a late press stops no later turn. While one only waits
   * to start it is null and `busy` is true: the phone has no Stop yet.
   */
  turn: Schema.NullOr(Schema.Int),
  /** What Try again repeats, or null while nothing is due. */
  retry: Schema.NullOr(Schema.Struct({ searchModel: Schema.NullOr(Schema.String) })),
  /** Each card, for as long as it waits on the person. */
  questions: Schema.Array(Question),
  site: Schema.NullOr(Site),
  fit: Schema.NullOr(Fit),
  cvChanges: Schema.NullOr(CvChanges),
  /** Why the agent's last turn ended, once it did, and what the agent or its provider said. */
  ended: Schema.NullOr(
    Schema.Struct({ reason: Schema.String, said: Schema.optionalKey(Schema.String) }),
  ),
  /** Whether the approved CV's PDF can be asked for. */
  cvSaved: Schema.Boolean,
});
export type PhoneJob = typeof PhoneJob.Type;
