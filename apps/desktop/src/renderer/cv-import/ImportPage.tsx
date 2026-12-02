import { useTranslation } from "react-i18next";
import { AppFrame } from "../frame/AppFrame.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import type { SettingsState } from "../use-settings.ts";
import { Button, PageHeader } from "@applycalm/ui";
import { ChooseFiles } from "./ChooseFiles.tsx";
import { PROBLEM_FILES } from "../preview/data/import.ts";
import { ReadingFiles } from "./ReadingFiles.tsx";
import { ReviewFound } from "./ReviewFound.tsx";

/**
 * How far the import has come: no file yet, files being read, files that cannot be used, or what
 * was found to check.
 */
export type ImportStep = "choose" | "reading" | "problems" | "review";

interface ImportPageProps {
  readonly route: string;
  readonly step: ImportStep;
  readonly state: SettingsState;
}

function StepBody({ step }: { readonly step: ImportStep }) {
  if (step === "reading") return <ReadingFiles />;
  if (step === "problems") return <ReadingFiles files={PROBLEM_FILES} />;
  if (step === "review") return <ReviewFound />;
  return <ChooseFiles />;
}

/** Adding CVs from files: the person's PDF or DOCX files become CVs and profile entries. */
export function ImportPage({ route, step, state }: ImportPageProps) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  return (
    <AppFrame screen={route} current="cv" state={state}>
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader title={t("import.title")} parent={{ name: t("frame.cv"), href: `${base}cv` }}>
          {step === "review" ? <Button kind="main">{t("import.save")}</Button> : null}
        </PageHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-2xl flex-col px-6 py-6">
            <StepBody step={step} />
          </div>
        </div>
      </div>
    </AppFrame>
  );
}
