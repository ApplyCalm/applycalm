// What a CV says now that it did not say when its form was opened, as another device changed it.
import type { CvEditInput } from "../../shared/cvs.ts";

const PARTS = [
  "name",
  "title",
  "summary",
  "language",
  "template",
  "entries",
  "skillOrder",
] as const;
export type CvPart = (typeof PARTS)[number];
type Saved = Pick<CvEditInput, CvPart>;

/** The parts of the form that `newer` has in another way than `opened`, in the form's order. */
export const changedParts = (opened: Saved, newer: Saved): readonly CvPart[] =>
  PARTS.filter((part) => JSON.stringify(opened[part]) !== JSON.stringify(newer[part]));
