// A version of the CV as the comparison shows it (T3_FEATURES row 36).
import type { Language } from "../../shared/languages.ts";
import type { CvVersion } from "../../shared/two-models.ts";
import type { FeedItem } from "../preview/model.ts";
import { isKept } from "./cv-keep.ts";
import { cvCard, keptIn } from "./live-cv.ts";

type CvItem = Extract<FeedItem, { kind: "cv" }>;

const changesIn = ({ sections }: CvItem) =>
  sections.flatMap(({ lines }) =>
    lines.flatMap(({ change }) => (change === undefined ? [] : [change])),
  );

/** How many changes go into the CV. */
export const changesOn = (item: CvItem): number =>
  changesIn(item).filter(({ kept }) => kept).length;

/** The places of the changes that are off. */
export const changesOff = (item: CvItem): number[] =>
  changesIn(item).flatMap(({ index, kept }) => (kept || index === undefined ? [] : [index]));

/** The card of a version: as it was approved, or else with its switches as its own card has them. */
export function versionCard(
  { card, kept, off }: CvVersion,
  moved: ReadonlyMap<number, boolean>,
  language: Language,
): CvItem {
  const item = cvCard(new Date(0), card, language);
  const on =
    kept ??
    changesIn(item).flatMap(({ index }) =>
      index === undefined || !isKept({ off }, { moved }, index) ? [] : [index],
    );
  return {
    ...item,
    sections: item.sections.map((section) => ({ ...section, lines: keptIn(section.lines, on) })),
  };
}
