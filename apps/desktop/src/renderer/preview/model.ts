// The shapes of the preview's made-up data. Step 7 replaces them with the app's own records.
import type { Money } from "../format.ts";

/** Text the agent wrote, in the person's language. */
export interface Local {
  readonly en: string;
  readonly ar: string;
}

export type Status =
  | "inbox"
  | "inProgress"
  | "needsYou"
  | "ready"
  | "applied"
  | "interview"
  | "offer"
  | "archived";

export type Route = "site" | "board" | "email";

/** What a row that waits on the person names as the next step. */
export type Waiting = "site" | "fit" | "question" | "cvChanges" | "ready";

export type Step =
  | "openedJob"
  | "readJob"
  | "foundApplyPage"
  | "readProfile"
  | "comparedFit"
  | "wroteCv"
  | "savedPdf"
  | "openedForm"
  | "filledContact"
  | "attachedCv"
  | "filledHistory"
  | "usedSaved"
  | "checkedForm"
  | "stoppedBeforeSubmit"
  | "filling";

export interface StepRow {
  readonly at: Date;
  readonly step: Step;
  /** An address, a file or a question the step acted on. */
  readonly detail?: string;
}

export interface CvLine {
  readonly text: string;
  /** The line this one replaces, for a rewritten line. */
  readonly was?: string;
  readonly change?: {
    readonly kind: "added" | "removed" | "rewritten";
    /** The profile entry the line comes from. */
    readonly source: string;
    readonly kept: boolean;
  };
}

export interface CvSection {
  readonly heading: string;
  readonly lines: readonly CvLine[];
}

export type FeedItem =
  | {
      readonly kind: "run";
      readonly at: Date;
      readonly seconds: number;
      readonly steps: readonly StepRow[];
      readonly live?: boolean;
    }
  | { readonly kind: "agent"; readonly at: Date; readonly text: Local }
  /** A message the person wrote to the agent, in whichever language they wrote it. */
  | { readonly kind: "person"; readonly at: Date; readonly text: string }
  | {
      readonly kind: "site";
      readonly at: Date;
      readonly address: string;
      readonly confirmed: boolean;
    }
  | {
      readonly kind: "fit";
      readonly at: Date;
      /** The CV the agent proposes for the job, or the one the person chose. */
      readonly cv: string;
      /** Why the agent proposes that CV. */
      readonly reasons: readonly Local[];
      readonly strengths: readonly Local[];
      readonly gaps: readonly Local[];
      readonly chosen: boolean;
    }
  | {
      readonly kind: "cv";
      readonly at: Date;
      readonly language: "en" | "ar";
      readonly name: string;
      readonly headline: string;
      readonly sections: readonly CvSection[];
      readonly approvedAt?: Date;
    }
  | {
      readonly kind: "question";
      readonly at: Date;
      readonly question: string;
      readonly draft: string;
      readonly sentAt?: Date;
      readonly saved: boolean;
    }
  | {
      readonly kind: "ready";
      readonly at: Date;
      readonly filled: number;
      readonly fromProfile: number;
      readonly fromSaved: number;
      readonly answered: number;
      readonly file: string;
    }
  /** ApplyCalm found the posting closed before the person applied, and the agent stopped. */
  | { readonly kind: "closed"; readonly at: Date };

/** The CV an application uses: the person's CV it came from and the version made for the job. */
export interface UsedCv {
  readonly from: string;
  readonly version: number;
}

export interface Field {
  readonly name: string;
  readonly value: string;
  readonly kind: "text" | "file" | "long";
}

/** A stand-in for the employer's page. In the product it is a native view, not the app's DOM. */
export interface WebPage {
  readonly language: "en" | "ar";
  readonly company: string;
  readonly heading: string;
  readonly place: string;
  readonly intro?: readonly string[];
  readonly fields: readonly Field[];
  readonly submit?: string;
}

export interface Tab {
  readonly name: string;
  readonly host: string;
  readonly path: string;
}

/** What a row of the Applications list shows. Every application in progress is one too. */
export interface Listed {
  readonly id: string;
  readonly role: string;
  readonly company: string;
  readonly location: string;
  readonly route: Route;
  readonly status: Status;
  readonly changed: Date;
  readonly waiting?: Waiting;
  /** When ApplyCalm found the job's posting closed (ARCHITECTURE §6.3). */
  readonly postingClosed?: Date;
}

/** Something that happened to an application, as its record keeps it. */
export type RecordEvent =
  | { readonly kind: "saved"; readonly at: Date }
  | { readonly kind: "applied"; readonly at: Date }
  | { readonly kind: "moved"; readonly at: Date; readonly to: Status };

/**
 * An application that is not in progress, as its record keeps it: what was sent, the answers
 * given, the job description as it was saved, and what happened (PRD, Journey B step 9).
 */
export interface Kept extends Listed {
  /** The employer's site, when the application goes through one. */
  readonly site?: string;
  readonly siteConfirmed: boolean;
  readonly salary?: Money;
  readonly cv?: UsedCv & { readonly file: string };
  readonly answers: readonly { readonly question: string; readonly answer: string }[];
  readonly job: { readonly language: "en" | "ar"; readonly text: readonly string[] };
  readonly events: readonly RecordEvent[];
}

export interface Application {
  readonly id: string;
  readonly role: string;
  readonly company: string;
  readonly site: string;
  readonly siteConfirmed: boolean;
  readonly route: Route;
  readonly status: Status;
  readonly changed: Date;
  readonly waiting?: Waiting;
  readonly deadline?: Date;
  readonly salary?: Money;
  readonly location: string;
  readonly cv?: UsedCv;
  readonly postingClosed?: Date;
  readonly agentDriving: boolean;
  readonly tabs: readonly Tab[];
  readonly page: WebPage;
  readonly feed: readonly FeedItem[];
}

/** One thing the person did, as the profile keeps it. A tailored CV line points to one. */
export interface Entry {
  readonly id: string;
  readonly name: string;
  readonly text: string;
  readonly skills: readonly string[];
}

export interface Job {
  readonly id: string;
  readonly company: string;
  readonly role: string;
  readonly from: number;
  /** The year the job ended. A job the person still holds has none. */
  readonly to?: number;
  readonly entries: readonly Entry[];
}

export interface Study {
  readonly what: string;
  readonly where: string;
  readonly from: number;
  readonly to: number;
}

/** How to reach the person and what an application asks about them, each left out until known. */
export interface Contact {
  readonly name: string;
  readonly headline?: string;
  readonly email?: string;
  readonly phone?: string;
  readonly place?: string;
  readonly notice?: string;
  readonly links: readonly string[];
  /** One line for each country, in the person's words. */
  readonly rightToWork: readonly string[];
  readonly languages: readonly string[];
}

/** The person's profile: the verified source of every line of every CV (PRD, Screens). */
export interface Profile {
  /** Undefined until the person saves their contact facts. */
  readonly contact?: Contact;
  readonly jobs: readonly Job[];
  readonly studies: readonly Study[];
  readonly skills: readonly string[];
}

/** A line of a CV as it prints, and the profile entry it comes from. */
export interface CvSheetLine {
  readonly entry: string;
  readonly text: string;
}

/** One of the person's CVs, built on the one profile (ARCHITECTURE §6.2). */
export interface Cv {
  readonly id: string;
  readonly name: string;
  readonly language: "en" | "ar";
  /** The headline under the person's name: the CV's title (ARCHITECTURE §6.2). */
  readonly headline: string;
  readonly summary: string;
  /** The profile entries it shows, in its order, under its own headings. */
  readonly sections: readonly {
    readonly heading: string;
    readonly lines: readonly CvSheetLine[];
  }[];
  readonly lastUsed: Date;
}
