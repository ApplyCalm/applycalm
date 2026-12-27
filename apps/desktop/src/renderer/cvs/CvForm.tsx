// The form of a saved CV: what it says of itself, the profile entries it shows and the order of
// its skills (PRD, Screens; DESIGN.md, The CVs page).
import { cvSkills } from "@applycalm/core/cv-skills";
import { CV_NAME_MAX, CV_SUMMARY_MAX, CV_TITLE_MAX } from "@applycalm/core/phone-link/cvs";
import { Plus } from "lucide-react";
import { type ReactNode, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FOCUS, Icon, SearchPicker, TextField } from "@applycalm/ui";
import { type CvEditInput, type CvEntryChoice, type CvToEdit } from "../../shared/cvs.ts";
import { isolated } from "../format.ts";
import { LanguageSelect } from "../LanguageSelect.tsx";
import { pickerWords } from "../picker-words.ts";
import { FormPage } from "../profile/FormPage.tsx";
import type { Fields } from "../profile/form-values.ts";
import { AskedRemoval } from "../profile/Removal.tsx";
import { type Save, SaveRow, useProblemText, useSubmit } from "../profile/use-submit.tsx";
import type { SettingsState } from "../use-settings.ts";
import { type Clash, CvClash } from "./CvClash.tsx";
import { type CvPicks, readCv } from "./cv-values.ts";
import { OrderList } from "./OrderList.tsx";
import { TemplatePicker } from "./TemplatePicker.tsx";

interface CvFormProps {
  readonly route: string;
  readonly cv: CvToEdit;
  readonly state: SettingsState;
  readonly save: Save<CvEditInput>;
  /** Removes the CV. Undefined on a preview page, which removes nothing. */
  readonly remove: (() => Promise<void>) | undefined;
  /** The CV changed on another device since the form was opened, so its save kept nothing. */
  readonly clash?: Clash | undefined;
  /** The address asks for Remove's dialog to be open. */
  readonly asked: boolean;
}

interface GroupProps {
  readonly name: string;
  readonly hint: string;
  readonly children: ReactNode;
}

/** A part of the form that is no text field, with its name and hint as a text field has them. */
function Group({ name, hint, children }: GroupProps) {
  const [title, help] = [useId(), useId()];
  return (
    <div
      role="group"
      aria-labelledby={title}
      aria-describedby={help}
      className="flex flex-col gap-1"
    >
      <h2 id={title} className="text-small font-medium">
        {name}
      </h2>
      {children}
      <p id={help} className="text-small text-pretty text-ink-muted">
        {hint}
      </p>
    </div>
  );
}

const None = ({ children }: { readonly children: ReactNode }) => (
  <p className="text-body text-ink-muted">{children}</p>
);

const noteOf = ({ org }: CvEntryChoice) => (org === "" ? {} : { note: org });

interface EntriesProps {
  readonly shown: readonly CvEntryChoice[];
  readonly choices: readonly CvEntryChoice[];
  readonly change: (ids: string[]) => void;
}

/** The entries the CV shows in its order, and the pick of another from My profile. */
function CvEntries({ shown, choices, change }: EntriesProps) {
  const { t } = useTranslation();
  const ids = shown.map((entry) => entry.id);
  const others = choices.filter((entry) => !ids.includes(entry.id));
  return (
    <Group name={t("cvs.entries")} hint={t("cvs.entriesHint")}>
      {shown.length === 0 ? (
        <None>{t("cvs.noEntries")}</None>
      ) : (
        <OrderList
          label={t("cvs.entries")}
          rows={shown.map((entry) => ({ id: entry.id, name: entry.name, ...noteOf(entry) }))}
          onOrder={change}
          onRemove={(gone) => change(ids.filter((id) => id !== gone))}
        />
      )}
      {others.length === 0 ? null : (
        <div className="my-1">
          <SearchPicker
            part="cv-entry"
            label={t("cvs.addEntry")}
            triggerClass={`inline-flex h-8 items-center gap-1.5 rounded-control border border-line-strong bg-raised px-2 text-small text-ink hover:bg-lit ${FOCUS}`}
            trigger={
              <>
                <Icon icon={Plus} />
                {t("cvs.addEntry")}
              </>
            }
            groups={[
              {
                choices: others.map((entry) => ({
                  value: entry.id,
                  label: entry.name,
                  ...noteOf(entry),
                })),
                selected: null,
                onPick: (id) => change([...ids, id]),
              },
            ]}
            words={pickerWords(t)}
            side="bottom"
            align="start"
            popupClass="w-96"
          />
        </div>
      )}
    </Group>
  );
}

interface SkillsProps {
  readonly skills: readonly string[];
  readonly change: (order: string[]) => void;
}

/** The skills of the CV's entries, in the order they print. */
function CvSkills({ skills, change }: SkillsProps) {
  const { t } = useTranslation();
  return (
    <Group name={t("cvs.skills")} hint={t("cvs.skillsHint")}>
      {skills.length === 0 ? (
        <None>{t("cvs.noSkills")}</None>
      ) : (
        <OrderList
          label={t("cvs.skills")}
          rows={skills.map((skill) => ({ id: skill, name: skill }))}
          onOrder={change}
        />
      )}
    </Group>
  );
}

/** Remove CV, whose dialog names the CV as it is saved and says what stays. */
function CvRemoval({ cv, remove, asked }: Pick<CvFormProps, "cv" | "remove" | "asked">) {
  const { t } = useTranslation();
  return (
    <AskedRemoval
      label={t("cvs.remove")}
      title={t("remove.title", { name: isolated(cv.name) })}
      remove={remove}
      asked={asked}
    >
      <p>{t("cvs.removeKeeps")}</p>
    </AskedRemoval>
  );
}

/** What the form holds beside its text: the language, the entries and the order of the skills. */
function usePicks(cv: CvToEdit) {
  const [language, setLanguage] = useState(cv.language);
  const [entries, setEntries] = useState<readonly string[]>(cv.entries);
  const [template, setTemplate] = useState(cv.template);
  const [skillOrder, setSkillOrder] = useState<readonly string[]>(cv.skillOrder);
  const shown = entries.flatMap((id) => cv.choices.filter((choice) => choice.id === id));
  const skills = cvSkills(skillOrder, shown);
  const picks = { id: cv.id, language, entries, skillOrder, template, mark: cv.mark };
  return { picks, shown, skills, setLanguage, setTemplate, setEntries, setSkillOrder };
}

/** Reads the form as a save over the CV it was opened on, or over the newer one after `goesOver`. */
function useMark(clash: Clash | undefined) {
  const overRef = useRef(false);
  const read = (get: Fields, picks: CvPicks) => {
    const over = overRef.current ? clash : undefined;
    overRef.current = false;
    return readCv(get, over === undefined ? picks : { ...picks, mark: over.newer.mark });
  };
  const goesOver = () => {
    overRef.current = true;
  };
  return { read, goesOver };
}

export function CvForm({ route, cv, state, save, remove, clash, asked }: CvFormProps) {
  const { t } = useTranslation();
  const { picks, shown, skills, setLanguage, setTemplate, setEntries, setSkillOrder } =
    usePicks(cv);
  const { read, goesOver } = useMark(clash);
  const { problems, failed, onSubmit } = useSubmit((get) => read(get, picks), save);
  const problemText = useProblemText(CV_SUMMARY_MAX);
  const first = useMemo(() => [cv.language], [cv.language]);
  return (
    <FormPage route={route} current="cv" state={state} title={t("cvs.edit")} onSubmit={onSubmit}>
      <TextField
        name="name"
        label={t("cvs.name")}
        defaultValue={cv.name}
        description={t("cvs.nameHint")}
        error={problemText(problems.name)}
        maxLength={CV_NAME_MAX}
      />
      <TextField
        name="title"
        label={t("cvs.title")}
        defaultValue={cv.title}
        description={t("cvs.titleHint")}
        maxLength={CV_TITLE_MAX}
      />
      <TextField
        name="summary"
        label={t("cvs.summary")}
        defaultValue={cv.summary}
        error={problemText(problems.summary)}
        multiline
      />
      <Group name={t("cvs.language")} hint={t("cvs.languageHint")}>
        <LanguageSelect
          part="cv-language"
          label={t("cvs.language")}
          first={first}
          chosen={picks.language}
          choose={setLanguage}
        />
      </Group>
      <Group name={t("cvs.template")} hint={t("cvs.templateHint")}>
        <TemplatePicker printable={cv.printable} chosen={picks.template} choose={setTemplate} />
      </Group>
      <CvEntries shown={shown} choices={cv.choices} change={setEntries} />
      <CvSkills skills={skills} change={setSkillOrder} />
      <p className="text-small text-pretty text-ink-muted">{t("cvs.keepFile")}</p>
      {clash === undefined ? null : <CvClash clash={clash} onOver={goesOver} />}
      <SaveRow
        label={t("cvs.save")}
        failed={failed}
        remove={<CvRemoval cv={cv} remove={remove} asked={asked} />}
      />
    </FormPage>
  );
}
