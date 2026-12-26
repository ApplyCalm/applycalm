// A version of the CV as the comparison shows it (T3_FEATURES row 36).
import type { Language } from "../../shared/languages.ts";
import type { CvVersion } from "../../shared/two-models.ts";
import type { FeedItem } from "../preview/model.ts";
import { cvCard, keptIn } from "./live-cv.ts";

type CvItem = Extract<FeedItem, { kind: "cv" }>;

const changesIn = ({ sections }: CvItem) =>
  sections.flatMap(({ lines }) =>
    lines.flatMap(({ change }) => (change === undefined ? [] : [change])),
  );

/** How many changes go into the CV. */
export const changesOn = (item: CvItem): number =>
  changesIn(item).filter(({ kept }) => kept).length;

/** The card of a version: as it was approved, or else with the switches its person `moved`. */
export function versionCard(
  { card, kept }: CvVersion,
  moved: ReadonlyMap<number, boolean>,
  language: Language,
): CvItem {
  const item = cvCard(new Date(0), card, language);
  const on =
    kept ??
    changesIn(item).flatMap(({ index }) =>
      index === undefined || moved.get(index) === false ? [] : [index],
    );
  return {
    ...item,
    sections: item.sections.map((section) => ({ ...section, lines: keptIn(section.lines, on) })),
  };
}
