// Building a CV with the agent (ARCHITECTURE §7, step 1): from a page about the person, a file or
// their answers. The page shows the step the main process is at, so it opens where they left it.
import { Button, Icon, PageHeader } from "@applycalm/ui";
import { CircleAlert, RotateCcw } from "lucide-react";
import { type ReactNode, use, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { BuildState } from "../../shared/cv-build.ts";
import { ImportUnderWay } from "../cv-import/ImportUnderWay.tsx";
import { AppFrame } from "../frame/AppFrame.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import type { SettingsState } from "../use-settings.ts";
import { AnswersStep } from "./AnswersStep.tsx";
import { builtFor } from "./build-route.ts";
import { DoneStep } from "./DoneStep.tsx";
import { AskingStep, OfferStep } from "./OfferStep.tsx";
import { PageStep } from "./PageStep.tsx";
import { QuestionStep } from "./QuestionStep.tsx";
import { StartChoices } from "./StartChoices.tsx";
import { StartOver } from "./StartOver.tsx";
import { type BuildSteps, useBuild } from "./use-build.ts";

/** A press that failed on its way. What the person gave stays, and they can press again. */
function Failed({ steps }: { readonly steps: BuildSteps }) {
  const { t } = useTranslation();
  if (!steps.failed) return null;
  return (
    <p role="alert" className="flex items-center gap-2 text-small">
      <Icon icon={CircleAlert} className="text-danger" />
      {t("cvBuild.failed")}
    </p>
  );
}

/** What the CV is made from is in the import, whose page shows it at once. */
function ToImport() {
  const address = use(PageAddressContext);
  useEffect(() => address.go("#cv/import/build"), [address]);
  return null;
}

interface StepProps {
  readonly route: string;
  readonly state: SettingsState;
  readonly build: BuildState;
  readonly steps: BuildSteps;
}

function Step({ route, state, build, steps }: StepProps) {
  const { t } = useTranslation();
  const { cvImport } = useFrameData();
  const { step, from, cv } = build;
  if (step.kind === "import") return <ToImport />;
  if (step.kind === "offer") return <OfferStep {...{ state, step, steps }} />;
  if (step.kind === "asking") return <AskingStep since={new Date(step.since)} />;
  if (step.kind === "question")
    return <QuestionStep key={step.at} {...{ cv, steps }} at={step.at} asks={step.asks} />;
  if (step.kind === "answers")
    return <AnswersStep {...{ state, steps }} asks={step.asks} adds={cv !== null} />;
  if (step.kind === "done") return <DoneStep {...{ step, from, cv }} />;
  // One of the person's own files is in the import, which a new start would push aside.
  const held = cvImport === "reading" || cvImport === "waits";
  return (
    <>
      <p className="text-body text-pretty text-ink-muted">{t("cvBuild.intro")}</p>
      {held ? (
        <ImportUnderWay status={cvImport} />
      ) : (
        <StartChoices from={from ?? builtFor(route)} steps={steps} />
      )}
    </>
  );
}

function Unread({ again }: { readonly again: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="flex flex-col items-start gap-3">
      <p className="text-body">{t("cvBuild.unread")}</p>
      <Button icon={RotateCcw} onClick={again}>
        {t("cvBuild.tryAgain")}
      </Button>
    </div>
  );
}

/** The steps the person can still leave for a new start. */
const RESTARTS: ReadonlySet<string> = new Set(["offer", "question", "answers"]);

function Page({ children, end }: { readonly children: ReactNode; readonly end: ReactNode }) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <PageHeader title={t("cvBuild.title")} parent={{ name: t("frame.cv"), href: `${base}cv` }}>
        {end}
      </PageHeader>
      <div className="relative min-h-0 flex-1 page-scroll overflow-y-auto">
        <div className="mx-auto flex max-w-2xl flex-col gap-6 px-6 py-6">{children}</div>
      </div>
    </div>
  );
}

interface BuildScreenProps {
  readonly route: string;
  readonly state: SettingsState;
}

export function BuildScreen({ route, state }: BuildScreenProps) {
  const from = useMemo(() => builtFor(route), [route]);
  const { read, again, steps } = useBuild(from);
  const build = read !== undefined && "state" in read ? read.state : undefined;
  const failed = <Failed steps={steps} />;
  const restarts = build !== undefined && RESTARTS.has(build.step.kind);
  return (
    <AppFrame screen={route} current="cv" state={state}>
      {build?.step.kind === "page" ? (
        <PageStep parts={build.step.parts} trouble={failed} {...{ state, steps }} />
      ) : (
        <Page end={restarts ? <StartOver /> : null}>
          {failed}
          {read !== undefined && "unread" in read ? <Unread again={again} /> : null}
          {build === undefined ? null : <Step {...{ route, state, build, steps }} />}
        </Page>
      )}
    </AppFrame>
  );
}
