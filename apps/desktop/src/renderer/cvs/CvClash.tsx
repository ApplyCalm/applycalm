// What the form of a CV says when the CV changed on another device after it was opened (DESIGN.md,
// The CVs page). Nothing was saved, and the person chooses which of the two stays.
import { cvSkills } from "@applycalm/core/cv-skills";
import { Button } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { CircleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Icon } from "@applycalm/ui";
import type { CvToEdit } from "../../shared/cvs.ts";
import type { Language } from "../../shared/languages.ts";
import { listed } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import { nameOfLanguage } from "../language-names.ts";
import { changedParts, type CvPart } from "./cv-clash.ts";
import { templateWords } from "./templates.ts";

export interface Clash {
  /** The CV as the form was opened on it, and as it is now. */
  readonly opened: CvToEdit;
  readonly newer: CvToEdit;
  /** Opens the form anew on the newer one. */
  readonly take: () => void;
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

interface CvClashProps {
  readonly clash: Clash;
  /** The press is on a Save that goes over the newer one. */
  readonly onOver: () => void;
}

/** The newer CV's words for each part that changed, over the two ways on. */
export function CvClash({ clash: { opened, newer, take }, onOver }: CvClashProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const parts = changedParts(opened, newer);
  const named = names(t);
  return (
    <section
      role="alert"
      data-part="cv-clash"
      className="flex flex-col gap-3 rounded-card border border-line bg-raised p-4 text-body"
    >
      <div className="flex items-start gap-2">
        <span className="mt-0.5 text-attention">
          <Icon icon={CircleAlert} />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="font-medium">{t("cvs.clash.title")}</h2>
          <p className="text-pretty">{t("cvs.clash.help")}</p>
        </div>
      </div>
      {parts.length === 0 ? (
        <p className="text-pretty">{t("cvs.clash.elsewhere")}</p>
      ) : (
        <>
          <p>{t("cvs.clash.now")}</p>
          <dl className="flex flex-col gap-2">
            {parts.map((part) => (
              <div key={part}>
                <dt className="text-small text-ink-muted">{named[part]}</dt>
                <dd className="wrap-anywhere">
                  <bdi>{valueOf(t, newer, part, language) || t("cvs.clash.none")}</bdi>
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={take}>{t("cvs.clash.take")}</Button>
        <Button type="submit" onClick={onOver}>
          {t("cvs.clash.over")}
        </Button>
      </div>
      <p className="text-small text-pretty text-ink-muted">{t("cvs.clash.takeHelp")}</p>
    </section>
  );
}
