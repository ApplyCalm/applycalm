import { useTranslation } from "react-i18next";
import { BuildLink } from "../cv-build/BuildLink.tsx";
import type { ImportParts } from "../cv-import/ImportPage.tsx";
import { ImportScreen } from "../cv-import/ImportScreen.tsx";
import { useUnderWay } from "../cv-import/ImportUnderWay.tsx";
import { useFrameData } from "../frame/frame-data.ts";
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
  const { cvImport } = useFrameData();
  const words = useUnderWay();
  const importsFiles = cvImport === "reading" || cvImport === "waits";
  const around = ({ action, body }: ImportParts) => (
    <>
      {body}
      {action === null && !importsFiles ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-body">{cvImport ? words[cvImport] : t("cvBuild.offerCv")}</p>
          <BuildLink />
        </div>
      ) : null}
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
