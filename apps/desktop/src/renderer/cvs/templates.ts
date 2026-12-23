// The CV templates as the CVs page names them, and one CV as each of them prints it.
import type { TFunction } from "i18next";
import type { PrintableCv } from "@applycalm/resume-engine/print";
import type { CvTemplate } from "@applycalm/resume-engine/templates";

interface Words {
  readonly name: string;
  /** What sets it apart from the others. */
  readonly note: string;
}

export const templateWords = (t: TFunction): Readonly<Record<CvTemplate, Words>> => ({
  "clean-classic": { name: t("cvs.classic"), note: t("cvs.classicNote") },
  compact: { name: t("cvs.compact"), note: t("cvs.compactNote") },
  modern: { name: t("cvs.modern"), note: t("cvs.modernNote") },
});

type InEach = Readonly<Record<CvTemplate, PrintableCv>>;
const known = new WeakMap<PrintableCv, InEach>();

/**
 * The CV in every template, with `cv` itself as its own. Each of them leads back to the same three,
 * so a picture drawn for one is found again when the person chooses it.
 */
export function inEachTemplate(cv: PrintableCv): InEach {
  const found = known.get(cv);
  if (found !== undefined) return found;
  const as = (template: CvTemplate) => (template === cv.template ? cv : { ...cv, template });
  const each: InEach = {
    "clean-classic": as("clean-classic"),
    compact: as("compact"),
    modern: as("modern"),
  };
  for (const one of Object.values(each)) known.set(one, each);
  return each;
}
