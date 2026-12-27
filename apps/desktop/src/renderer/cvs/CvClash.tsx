// What the form of a CV says when the CV was changed or removed on another device after it was opened
// (DESIGN.md, The CVs page). Nothing was saved, and the person chooses which of the two stays.
import { cvSkills } from "@applycalm/core/cv-skills";
import { Button, FOCUS, Icon } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { CircleAlert } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { CvToEdit } from "../../shared/cvs.ts";
import type { Language } from "../../shared/languages.ts";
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

interface AnswerProps {
  readonly title: string;
  readonly help: string;
  readonly children: ReactNode;
}

/**
 * The form's answer to one save that kept nothing, which starts anew with the next. It takes the focus, so that it is in view and read
 * aloud, and so that the next Enter lands on no field and no button.
 */
function Answer({ title, help, children }: AnswerProps) {
  const card = useRef<HTMLElement>(null);
  const [name, about] = [useId(), useId()];
  useEffect(() => {
    card.current?.scrollIntoView({ block: "nearest" });
    card.current?.focus({ preventScroll: true });
  }, []);
  return (
    <section
      ref={card}
      tabIndex={-1}
      aria-labelledby={name}
      aria-describedby={about}
      data-part="cv-clash"
      className={`flex scroll-m-4 flex-col gap-3 rounded-card border border-line bg-raised p-4 text-body ${FOCUS}`}
    >
      <div className="flex items-start gap-2">
        <span className="mt-0.5 text-attention">
          <Icon icon={CircleAlert} />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id={name} className="font-medium">
            {title}
          </h2>
          <p id={about} className="text-pretty">
            {help}
          </p>
        </div>
      </div>
      {children}
    </section>
  );
}

/** What `newer` says for each part that is not as in `opened`. */
function Newer({ opened, newer }: { readonly opened: CvToEdit; readonly newer: CvToEdit }) {
  const { t } = useTranslation();
  const language = useLanguage();
  const parts = changedParts(opened, newer);
  const named = names(t);
  if (parts.length === 0) return <p className="text-pretty">{t("cvs.clash.elsewhere")}</p>;
  return (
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
  );
}

interface ElsewhereProps extends Found {
  readonly opened: CvToEdit;
  /** Saves `form` over the newer CV, for the one press on the button that says so. */
  readonly onOver: (form: HTMLFormElement, newer: CvToEdit) => void;
}

/** The CV was changed or removed on another device, with the ways on. No button here submits the
 * form, as Enter in a field would press it. */
export function Elsewhere({ there, opened, onTake, onLeave, onOver }: ElsewhereProps) {
  const { t } = useTranslation();
  const { cv: newer } = there;
  if (newer === null)
    return (
      <Answer key={there.save} title={t("cvs.clash.goneTitle")} help={t("cvs.clash.goneHelp")}>
        <div>
          <Button onClick={onLeave}>{t("cvs.clash.leave")}</Button>
        </div>
      </Answer>
    );
  return (
    <Answer key={there.save} title={t("cvs.clash.title")} help={t("cvs.clash.help")}>
      <Newer {...{ opened, newer }} />
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => onTake(newer)}>{t("cvs.clash.take")}</Button>
        <Button
          onClick={({ currentTarget: { form } }) => {
            if (form !== null) onOver(form, newer);
          }}
        >
          {t("cvs.clash.over")}
        </Button>
      </div>
      <p className="text-small text-pretty text-ink-muted">{t("cvs.clash.takeHelp")}</p>
    </Answer>
  );
}
