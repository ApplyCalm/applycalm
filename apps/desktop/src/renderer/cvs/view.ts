// What the CVs page draws, from made-up data on a preview page or from the workspace on the live
// one (PRD, Screens; DESIGN.md, The CVs page).
import type { PrintableCv } from "@applycalm/resume-engine/print";
import type { CvRow } from "../../shared/cvs.ts";

/** A row of the list. */
export interface CvItem {
  readonly id: string;
  readonly name: string;
  /** The language the CV is written in, such as en or ar. */
  readonly language: string;
  readonly title: string;
  /** When an application last used it, or undefined before any did. */
  readonly lastUsed: Date | undefined;
}

/** A profile entry the open CV shows, which links to it in My profile. */
export interface CvEntryLink {
  readonly id: string;
  readonly name: string;
  readonly org: string;
}

/** The open CV: its row, its entries in its order, and what its sheet prints. */
export interface OpenCv extends CvItem {
  readonly entries: readonly CvEntryLink[];
  readonly printable: PrintableCv;
  readonly original: CvRow["original"];
}

/** Every CV, the one used last first, and the one open, or none when there is no CV. */
export interface CvsView {
  readonly cvs: readonly CvItem[];
  readonly open: OpenCv | undefined;
}
