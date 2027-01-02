// The short view of one application, as `getJob` answers a phone: what its cards show and what the
// answer to each card has to name. It is apart from the desktop's own view, so that one can change
// without breaking a phone.
import { Schema } from "effect";
import { Moment } from "./fields.ts";
import { MadeKind, NeedKind } from "./messages.ts";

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
  optionalDemographic: Schema.optionalKey(Schema.Literal(true)),
  /** The saved answer the draft translates. */
  original: Schema.optionalKey(Schema.Struct({ text: Schema.String, language: Schema.String })),
  /** The form's own options for the field. */
  options: Schema.optionalKey(Texts),
});

const Site = Schema.Struct({
  address: Schema.String,
  domain: Schema.String,
  /** When the agent asked, which the answer repeats, so a late one answers no later question. */
  asked: Moment,
  /** The form is a job board's own. */
  board: Schema.optionalKey(Schema.Literal(true)),
  /** It is a government job portal, which an older app asks about as a board. */
  portal: Schema.optionalKey(Schema.Literal(true)),
  /** On a portal's card, the form is a job board's own if the site is no portal. */
  onBoard: Schema.optionalKey(Schema.Literal(true)),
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
  /** Its name, once the person removed it and has to choose another. */
  removed: Schema.optionalKey(Schema.String),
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
  /**
   * A number each proposal of changes has for itself. The switches and the comments of one stay when
   * the CV changes under them, and start over with the next. An older computer sends none.
   */
  proposal: Schema.optionalKey(Schema.Int),
  /** The person sent comments that the agent has not answered. */
  asked: Schema.optionalKey(Schema.Literal(true)),
  /** Those comments, the last on each change. A phone whose sending was cut off sees if they came. */
  comments: Schema.optionalKey(
    Schema.Array(Schema.Struct({ index: Schema.Int, text: Schema.String })),
  ),
  /** The computer draws the pages of the PDF for `cvPage`. */
  pictured: Schema.optionalKey(Schema.Literal(true)),
  /** The file the person gave for this CV, while the app has it. ApplyCalm's PDF goes without one. */
  original: Schema.optionalKey(
    Schema.Struct({
      /** The name an employer sees. */
      name: Schema.String,
      /** Whether that file goes once no change is kept, unless the person picks the PDF. */
      goes: Schema.Boolean,
      /** Whether text can be read from it. An employer's system may read nothing from a scan. */
      hasText: Schema.Boolean,
    }),
  ),
});

/** What `approveCv` takes from a phone. It names all it approves, so nothing is taken as meant. */
export const ApproveCv = Schema.Struct({
  application: Schema.String,
  /** The `revision` the person read, which another file of theirs changes too. */
  revision: Schema.String,
  /** The places of the changes kept. */
  kept: Schema.Array(Schema.Int),
  /** True sends the person's own file, which has no change in it, and false ApplyCalm's PDF. */
  own: Schema.Boolean,
});

/** The answer to it: true once the CV is approved, or why it is not. */
export const CvApproved = Schema.Union([
  Schema.Literal(true),
  Schema.Literals([
    /** The CV or the person's file is another than they read, so they read it again. */
    "changed",
    /** No change waits any more, as after an approval on the computer. */
    "notWaiting",
    /** The agent works on the person's comments. */
    "agentAtWork",
  ]),
]);
export type CvApproved = typeof CvApproved.Type;

/** The last page of a PDF a phone sees. The person reads any after it on the computer. */
export const CV_PAGES_MAX = 20;

/** What `cvPage` takes: the approval the person could give, and which page of its PDF to show. */
export const CvPageAsked = Schema.Struct({
  ...ApproveCv.fields,
  /** The first page is 1. */
  page: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: CV_PAGES_MAX })),
});
export type CvPageAsked = typeof CvPageAsked.Type;

/** A page of a PDF as a picture. */
export const PagePicture = Schema.Struct({
  /** How many pages the PDF has, which can be more than a phone sees. */
  pages: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
  /** The picture's size in its own pixels. */
  width: Schema.Int,
  height: Schema.Int,
  /** The JPEG in base64, as a phone shows a picture from memory by such an address alone. */
  jpeg: Schema.String,
  /** The page's words for a screen reader. Empty when the computer cannot read them right. */
  text: Schema.String,
  /** The first page's `text` is that of the whole CV, as no page's own can be read right. That page has it too. */
  onFirst: Schema.optionalKey(Schema.Literal(true)),
});
export type PagePicture = typeof PagePicture.Type;

/** The answer to it: the page, or why there is none. */
export const CvPage = Schema.Union([
  PagePicture,
  Schema.Literals([
    "changed",
    "notWaiting",
    "agentAtWork",
    /** The person's own file is no PDF, or one that does not open, so it shows on the computer. */
    "noPicture",
  ]),
]);
export type CvPage = typeof CvPage.Type;

/** The steps the computer names in the history, and the phone has words for. */
export type PastStep =
  | "foundJob"
  | "openedJob"
  | "readJob"
  | "foundApplyPage"
  | "foundBoardForm"
  | "siteConfirmed"
  | "siteRefused"
  | "boardConfirmed"
  | "boardRefused"
  | "notPortal"
  | "framedConfirmed"
  | "framedRefused"
  | "choseCv"
  | "wroteCv"
  | "askedCvChanges"
  | "savedCv"
  | "filled"
  | "attachedCv"
  | "answered"
  | "leftBlank"
  | "ready"
  /** The application's page said that it arrived. */
  | "arrived"
  /** The person said that they sent it. */
  | "markedApplied";

/** One thing that happened. A phone passes over a `what` it does not know. */
const Past = Schema.Struct({
  what: Schema.String,
  at: Moment,
  /** The site, the CV or the question it is about. */
  about: Schema.optionalKey(Schema.String),
});

const HeldForm = Schema.Struct({
  /** Names the form in `sendHeldForm`. */
  form: Schema.String,
  /** The site it would go to. */
  site: Schema.String,
  /** The tab that holds it, which the phone takes before it sends the form. */
  tab: Schema.Int,
  /** Whether it can go now. Not while another turn has the tab, or a note is still being saved. */
  ready: Schema.Boolean,
  /** Whether the person's Send it let it go, and its site has not answered yet. */
  letGo: Schema.optionalKey(Schema.Literal(true)),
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
  /** What stands ready in place of a filled-in form. A computer from before this leaves it out. */
  made: Schema.optionalKey(MadeKind),
  /**
   * The step in hand of the four of an application on a form. Those before it are done. It is left
   * out for one that takes other steps, and by a computer from before this.
   */
  step: Schema.optionalKey(Schema.Literals(["site", "cv", "form", "submit"])),
  /** Whether the agent works on it now, is about to, or has it in the line. */
  busy: Schema.Boolean,
  /** Whether it waits in the line for the application the agent works on. */
  inLine: Schema.optionalKey(Schema.Literal(true)),
  /**
   * The turn at work, which Stop names, so a late press stops no later turn. While one only waits
   * to start it is null and `busy` is true: the phone has no Stop yet. With `inLine` a Stop that
   * says `inLine` too takes the application out of the line.
   */
  turn: Schema.NullOr(Schema.Int),
  /** What Try again repeats, or null while nothing is due. */
  retry: Schema.NullOr(Schema.Struct({ searchModel: Schema.NullOr(Schema.String) })),
  /** The next step may still start by itself, so nobody can say yet whether it waits. */
  settling: Schema.optionalKey(Schema.Literal(true)),
  /** Each card, for as long as it waits on the person. */
  questions: Schema.Array(Question),
  site: Schema.NullOr(Site),
  fit: Schema.NullOr(Fit),
  cvChanges: Schema.NullOr(CvChanges),
  /** The forms a page wanted to send without the person's press, which wait for their Send it. A
   * computer from before this sends none. */
  forms: Schema.optionalKey(Schema.Array(HeldForm)),
  /** The site of the form the person sent last, when its page did not say that it arrived. */
  maybeSent: Schema.optionalKey(Schema.Struct({ site: Schema.String })),
  /** Whether it is under Applied there, as once its form arrived. */
  applied: Schema.optionalKey(Schema.Literal(true)),
  /** Why the agent's last turn ended, once it did, and what the agent or its provider said. */
  ended: Schema.NullOr(
    Schema.Struct({
      reason: Schema.String,
      said: Schema.optionalKey(Schema.String),
      /** When the usage limit it ended at resets, where the agent said it. */
      resetsAt: Schema.optionalKey(Moment),
    }),
  ),
  /** Whether the approved CV's PDF can be asked for, which is always ApplyCalm's. */
  cvSaved: Schema.Boolean,
  /** The name of the person's own file, when they approved it and the form took no other. */
  ownSent: Schema.optionalKey(Schema.String),
  /** The last things that happened, the latest last. A computer from before this sends none. */
  history: Schema.optionalKey(Schema.Array(Past)),
});
export type PhoneJob = typeof PhoneJob.Type;
