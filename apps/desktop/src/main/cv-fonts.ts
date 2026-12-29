import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { FontFile } from "@applycalm/resume-engine/print";

/** One face the printed CV carries, the file that holds it and the package it comes from. */
export interface CvFace {
  readonly family: string;
  readonly weight: number;
  readonly file: string;
  readonly from: string;
  /** The code points the face is for, when it holds only some. */
  readonly unicodeRange?: string;
}

const PLEX = "@fontsource/ibm-plex-sans";
const PLEX_ARABIC = "@fontsource/ibm-plex-sans-arabic";
// The ranges @fontsource gives each Latin face in its CSS, so a name such as Şükrü takes its Ş from
// the Latin Extended face and stays in IBM Plex Sans.
const LATIN =
  "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
const LATIN_EXT =
  "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";

export const CV_FACES: readonly CvFace[] = [
  {
    family: "IBM Plex Sans",
    weight: 400,
    file: "ibm-plex-sans-latin-400-normal.woff2",
    from: PLEX,
    unicodeRange: LATIN,
  },
  {
    family: "IBM Plex Sans",
    weight: 500,
    file: "ibm-plex-sans-latin-500-normal.woff2",
    from: PLEX,
    unicodeRange: LATIN,
  },
  {
    family: "IBM Plex Sans",
    weight: 400,
    file: "ibm-plex-sans-latin-ext-400-normal.woff2",
    from: PLEX,
    unicodeRange: LATIN_EXT,
  },
  {
    family: "IBM Plex Sans",
    weight: 500,
    file: "ibm-plex-sans-latin-ext-500-normal.woff2",
    from: PLEX,
    unicodeRange: LATIN_EXT,
  },
  {
    family: "IBM Plex Sans Arabic",
    weight: 400,
    file: "ibm-plex-sans-arabic-arabic-400-normal.woff2",
    from: PLEX_ARABIC,
  },
  {
    family: "IBM Plex Sans Arabic",
    weight: 500,
    file: "ibm-plex-sans-arabic-arabic-500-normal.woff2",
    from: PLEX_ARABIC,
  },
];

/** The faces in `folder`, where the build puts them, kept once they were read. */
export function facesIn(folder: string): () => Promise<FontFile[]> {
  let faces: Promise<FontFile[]> | undefined;
  return async () => {
    const reading = (faces ??= readCvFonts((face) => join(folder, face.file)));
    try {
      return await reading;
    } catch (error) {
      // The next print reads them again, unless another one does by now.
      if (faces === reading) faces = undefined;
      throw error;
    }
  };
}

/** Each face of the CV, read from where `locate` says its file is, as the page embeds it. */
export function readCvFonts(locate: (face: CvFace) => string): Promise<FontFile[]> {
  return Promise.all(
    CV_FACES.map(async (face) => ({
      family: face.family,
      weight: face.weight,
      source: `data:font/woff2;base64,${(await readFile(locate(face))).toString("base64")}`,
      ...(face.unicodeRange === undefined ? {} : { unicodeRange: face.unicodeRange }),
    })),
  );
}
