// The form of a saved CV: what it says of itself, the profile entries it shows and the order of
// its skills (PRD, Screens; DESIGN.md, The CVs page).
import { cvSkills } from "@applycalm/core/cv-skills";
import { CV_NAME_MAX, CV_SUMMARY_MAX, CV_TITLE_MAX } from "@applycalm/core/phone-link/cvs";
import { Plus } from "lucide-react";
import { type ReactNode, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FOCUS, Icon, SearchPicker, TextField } from "@applycalm/ui";
import { type CvEditInput, type CvEntryChoice, type CvToEdit } from "../../shared/cvs.ts";
import { isolated } from "../format.ts";
import { LanguageSelect } from "../LanguageSelect.tsx";
import { pickerWords } from "../picker-words.ts";
import { FormPage } from "../profile/FormPage.tsx";
import { AskedRemoval } from "../profile/Removal.tsx";
import { type Save, SaveRow, useProblemText, useSubmit } from "../profile/use-submit.tsx";
import type { SettingsState } from "../use-settings.ts";
import { entriesToAdd, readCv } from "./cv-values.ts";
import { CvElsewhere, type Found } from "./CvClash.tsx";
import { OrderList } from "./OrderList.tsx";
import { TemplatePicker } from "./TemplatePicker.tsx";

interface CvFormProps {
  readonly route: string;
  readonly cv: CvToEdit;
  readonly state: SettingsState;
  readonly save: Save<CvEditInput>;
  /** Removes the CV. Undefined on a preview page, which removes nothing. */
  readonly remove: (() => Promise<void>) | undefined;
  /** What a save found in place of the CV the form was opened on, so it kept nothing. */
  readonly elsewhere?: Found | undefined;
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
  const others = entriesToAdd(choices, ids);
  const add = useRef<HTMLDivElement>(null);
  const lastWent = useRef(false);
  useLayoutEffect(() => {
    if (!lastWent.current) return;
    lastWent.current = false;
    // The list went with its last entry, and the focus with it.
    add.current?.querySelector("button")?.focus();
  });
  const remove = (gone: string) => {
    lastWent.current = ids.length === 1;
    change(ids.filter((id) => id !== gone));
  };
  return (
    <Group name={t("cvs.entries")} hint={t("cvs.entriesHint")}>
      {shown.length === 0 ? (
        <None>{t("cvs.noEntries")}</None>
      ) : (
        <OrderList
          label={t("cvs.entries")}
          rows={shown.map((entry) => ({ id: entry.id, name: entry.name, ...noteOf(entry) }))}
          onOrder={change}
          onRemove={remove}
        />
      )}
      {others.length === 0 ? null : (
        <div ref={add} className="my-1">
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

export function CvForm({ route, cv, state, save, remove, elsewhere, asked }: CvFormProps) {
  const { t } = useTranslation();
  const { picks, shown, skills, setLanguage, setTemplate, setEntries, setSkillOrder } =
    usePicks(cv);
  const { problems, failed, onSubmit, saveAs } = useSubmit((get) => readCv(get, picks), save);
  const over = (form: HTMLFormElement, { mark }: CvToEdit) =>
    saveAs(form, (get) => readCv(get, { ...picks, mark }));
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
      {elsewhere === undefined ? null : <CvElsewhere {...elsewhere} opened={cv} onOver={over} />}
      <SaveRow
        label={t("cvs.save")}
        failed={failed}
        remove={<CvRemoval cv={cv} remove={remove} asked={asked} />}
      />
    </FormPage>
  );
}
