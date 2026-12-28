import { useTranslation } from "react-i18next";
import { isolated } from "../format.ts";
import type { Study, Marked } from "../../shared/profile.ts";
import type { StudyInput } from "@applycalm/core/profile-inputs";
import { TextField } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";
import { readStudy } from "@applycalm/core/profile-forms";
import { FormPage, YearFields } from "./FormPage.tsx";
import { Removal, type Removing } from "./Removal.tsx";
import { type Save, SaveRow, useProblemText } from "./use-submit.tsx";
import { type Opened, useRowForm } from "./use-row-form.tsx";

interface StudyFormProps {
  readonly route: string;
  readonly state: SettingsState;
  readonly opened: Opened;
  /** The study to edit, or undefined for a new one. */
  readonly study?: Study;
  readonly save: Save<Marked<StudyInput>>;
  readonly removing?: Removing;
}

/** A course or a degree, new or open to edit. Either year may be left out. */
export function StudyForm({ route, state, opened, study, save, removing }: StudyFormProps) {
  const { t } = useTranslation();
  const { problems, failed, onSubmit, clash } = useRowForm(
    (get) => readStudy(get, study?.id ?? null),
    save,
    opened,
  );
  const problem = useProblemText();
  const remove =
    study === undefined || removing === undefined ? null : (
      <Removal
        removing={removing}
        id={study.id}
        label={t("study.remove")}
        title={t("remove.title", { name: isolated(removing.called.name) })}
      />
    );
  return (
    <FormPage
      route={route}
      current="profile"
      state={state}
      title={study === undefined ? t("study.new") : t("study.edit")}
      onSubmit={onSubmit}
    >
      <TextField
        name="what"
        label={t("study.what")}
        defaultValue={study?.what ?? ""}
        error={problem(problems.what)}
      />
      <TextField
        name="where"
        label={t("study.where")}
        defaultValue={study?.where ?? ""}
        error={problem(problems.where)}
      />
      <YearFields
        from={study?.from}
        to={study?.to}
        fromError={problem(problems.from)}
        toError={problem(problems.to)}
      />
      {clash}
      <SaveRow label={t("study.save")} failed={failed} remove={remove} />
    </FormPage>
  );
}
