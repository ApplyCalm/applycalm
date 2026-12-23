import { useTranslation } from "react-i18next";
import type { ImportParts } from "../cv-import/ImportPage.tsx";
import { ImportScreen } from "../cv-import/ImportScreen.tsx";
import type { SettingsState } from "../use-settings.ts";
import { StepActions, StepHeading } from "./Step.tsx";
import { routeOf } from "./steps.ts";

interface AddCvsProps {
  readonly state: SettingsState;
  readonly onNext: () => void;
}

/** The CV import and its check of what the AI found, as a step (PRD, Journey A step 4). */
export function AddCvs({ state, onNext }: AddCvsProps) {
  const { t } = useTranslation();
  const around = ({ action, body }: ImportParts) => (
    <>
      {body}
      <StepActions onSkip={onNext}>{action}</StepActions>
    </>
  );
  return (
    <>
      <StepHeading title={t("setup.cvs.title")}>{t("setup.cvs.intro")}</StepHeading>
      <ImportScreen route={routeOf("cvs")} state={state} onSaved={onNext} around={around} />
    </>
  );
}
