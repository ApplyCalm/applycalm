// What the form of a CV says when the CV was changed or removed on another device after it was opened
// (DESIGN.md, The CVs page). Nothing was saved, and the person chooses which of the two stays.
import { cvSkills } from "@applycalm/core/cv-skills";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import type { CvToEdit } from "../../shared/cvs.ts";
import type { Language } from "../../shared/languages.ts";
import { Elsewhere, type ElsewhereWords } from "../Elsewhere.tsx";
import { listed } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import { nameOfLanguage } from "../language-names.ts";
import { changedParts, type CvPart } from "./cv-clash.ts";
import { templateWords } from "./templates.ts";

/** What a save found in place of the CV the form was opened on, and which save it was. */
export interface Found {
  /** The CV as it is now, or null once it was removed. */
  readonly there: { readonly cv: CvToEdit | null; readonly save: number };
  /** Opens the form anew on the newer one. */
  readonly onTake: (cv: CvToEdit) => void;
  /** Leaves for the CVs. */
  readonly onLeave: () => void;
}

const names = (t: TFunction): Readonly<Record<CvPart, string>> => ({
  name: t("cvs.name"),
  title: t("cvs.title"),
  summary: t("cvs.summary"),
  language: t("cvs.language"),
  template: t("cvs.template"),
  entries: t("cvs.entries"),
  skillOrder: t("cvs.skills"),
});

/** What `cv` has for `part`, as a person reads it. */
function valueOf(t: TFunction, cv: CvToEdit, part: CvPart, language: Language): string {
  const shown = cv.entries.flatMap((id) => cv.choices.filter((choice) => choice.id === id));
  if (part === "entries")
    return listed(
      shown.map(({ name }) => name),
      language,
    );
  if (part === "skillOrder") return listed(cvSkills(cv.skillOrder, shown), language);
  if (part === "language") return nameOfLanguage(cv.language, language);
  if (part === "template") return templateWords(t)[cv.template].name;
  return cv[part];
}

interface CvElsewhereProps extends Found {
  readonly opened: CvToEdit;
  /** Saves `form` over the newer CV, for the one press on the button that says so. */
  readonly onOver: (form: HTMLFormElement, newer: CvToEdit) => void;
}

const cardWords = (t: TFunction): ElsewhereWords => ({
  title: t("cvs.clash.title"),
  help: t("cvs.clash.help"),
  now: t("cvs.clash.now"),
  elsewhere: t("cvs.clash.elsewhere"),
  none: t("cvs.clash.none"),
  take: t("cvs.clash.take"),
  takeHelp: t("cvs.clash.takeHelp"),
  over: t("cvs.clash.over"),
  goneTitle: t("cvs.clash.goneTitle"),
  goneHelp: t("cvs.clash.goneHelp"),
  leave: t("cvs.clash.leave"),
});

/** The CV was changed or removed on another device, with the ways on. */
export function CvElsewhere({ there, opened, onTake, onLeave, onOver }: CvElsewhereProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { cv: newer, save } = there;
  const named = names(t);
  return (
    <Elsewhere
      part="cv-clash"
      {...{ save, onLeave }}
      words={cardWords(t)}
      said={
        newer &&
        changedParts(opened, newer).map(
          (part) => [named[part], valueOf(t, newer, part, language)] as const,
        )
      }
      onTake={() => newer && onTake(newer)}
      onOver={(form) => newer && onOver(form, newer)}
    />
  );
}
