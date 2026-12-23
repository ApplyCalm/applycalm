// The CV of an application, as the screens show it.

/** The CV an application uses: the person's CV it came from and the version made for the job. */
export interface UsedCv {
  /** The id of the person's CV it came from. */
  readonly from: string;
  /** That CV's name, as the person named it. */
  readonly name: string;
  readonly version: number;
}

/** The CV of an application whose files are saved. */
export interface SentCv extends UsedCv {
  /** The name of the file the employer gets. */
  readonly file: string;
  /** The file is the person's own, so the page draws nothing of it. */
  readonly own?: true;
}
