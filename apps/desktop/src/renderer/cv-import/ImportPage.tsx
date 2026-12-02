import { FileSearch } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AppFrame } from "../frame/AppFrame.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import type { SettingsState } from "../use-settings.ts";
import { Button, PageHeader } from "@applycalm/ui";
import { ChooseFiles } from "./ChooseFiles.tsx";
import {
  CODEX_VERSION,
  OTHER_PROVIDER,
  PROBLEM_FILES,
  READY_FILES,
} from "../preview/data/import.ts";
import { ReadingFiles } from "./ReadingFiles.tsx";
import { ReviewFound } from "./ReviewFound.tsx";
import { NothingFound, ProviderQuestion, RunRefused } from "./RunNotice.tsx";

/**
 * How far the import has come: no file yet, files read and waiting for Find entries, files that
 * cannot be used, the agent's run, a run Codex refused or that found nothing, or what was found.
 */
export type ImportStep =
  | "choose"
  | "ready"
  | "problems"
  | "reading"
  | "provider"
  | "refused"
  | "nothing"
  | "review";

/** The steps whose main action is Find entries. */
const BEFORE_RUN: ReadonlySet<ImportStep> = new Set(["ready", "problems", "refused", "nothing"]);

interface ImportPageProps {
  readonly route: string;
  readonly step: ImportStep;
  readonly state: SettingsState;
}

function StepBody({ step }: { readonly step: ImportStep }) {
  if (step === "reading") return <ReadingFiles />;
  if (step === "ready") return <ReadingFiles files={READY_FILES} ready />;
  if (step === "problems") return <ReadingFiles files={PROBLEM_FILES} ready />;
  if (step === "review") return <ReviewFound />;
  if (step === "choose") return <ChooseFiles />;
  return (
    <div className="flex flex-col gap-6">
      <RunNotice step={step} />
      <ReadingFiles files={READY_FILES} ready />
    </div>
  );
}

function RunNotice({ step }: { readonly step: ImportStep }) {
  if (step === "provider") return <ProviderQuestion provider={OTHER_PROVIDER} />;
  if (step === "refused") return <RunRefused reason="signedOut" version={CODEX_VERSION} />;
  return <NothingFound />;
}

function MainAction({ step }: { readonly step: ImportStep }) {
  const { t } = useTranslation();
  if (step === "review") return <Button kind="main">{t("import.save")}</Button>;
  if (!BEFORE_RUN.has(step)) return null;
  return (
    <Button kind="main" icon={FileSearch}>
      {t("import.find")}
    </Button>
  );
}

/** Adding CVs from files: the person's PDF or DOCX files become CVs and profile entries. */
export function ImportPage({ route, step, state }: ImportPageProps) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  return (
    <AppFrame screen={route} current="cv" state={state}>
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader title={t("import.title")} parent={{ name: t("frame.cv"), href: `${base}cv` }}>
          <MainAction step={step} />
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
