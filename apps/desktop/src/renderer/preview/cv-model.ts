// The CV of an application, as the screens show it.

/** A line of a CV as it prints, and the profile entry it comes from. */
export interface CvSheetLine {
  readonly entry: string;
  readonly text: string;
}

/** The CV an application uses: the person's CV it came from and the version made for the job. */
export interface UsedCv {
  /** The id of the person's CV it came from. */
  readonly from: string;
  /** That CV's name, as the person named it. */
  readonly name: string;
  readonly version: number;
}

/** A CV's file, by the name the employer sees, and whether the person or ApplyCalm made it. */
export interface NamedCvFile {
  readonly name: string;
  readonly whose: "own" | "madePdf" | "madeWord";
}

/** The CV of an application whose files are saved. */
export interface SentCv extends UsedCv {
  /** The name of the file the employer gets. */
  readonly file: string;
  /** Who made the file. The page draws nothing of the person's own. */
  readonly whose: NamedCvFile["whose"];
}
