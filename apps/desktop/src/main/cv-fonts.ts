import { readFile } from "node:fs/promises";
import type { FontFile } from "@applycalm/resume-engine/print";

/** One face the printed CV carries, the file that holds it and the package it comes from. */
export interface CvFace {
  readonly family: string;
  readonly weight: number;
  readonly file: string;
  readonly from: string;
}

const PLEX = "@fontsource/ibm-plex-sans";
const PLEX_ARABIC = "@fontsource/ibm-plex-sans-arabic";

export const CV_FACES: readonly CvFace[] = [
  {
    family: "IBM Plex Sans",
    weight: 400,
    file: "ibm-plex-sans-latin-400-normal.woff2",
    from: PLEX,
  },
  {
    family: "IBM Plex Sans",
    weight: 500,
    file: "ibm-plex-sans-latin-500-normal.woff2",
    from: PLEX,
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

/** Each face of the CV, read from where `locate` says its file is, as the page embeds it. */
export function readCvFonts(locate: (face: CvFace) => string): Promise<FontFile[]> {
  return Promise.all(
    CV_FACES.map(async (face) => ({
      family: face.family,
      weight: face.weight,
      source: `data:font/woff2;base64,${(await readFile(locate(face))).toString("base64")}`,
    })),
  );
}
