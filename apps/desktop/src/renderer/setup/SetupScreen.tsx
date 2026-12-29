import type { TFunction } from "i18next";
import { useContext, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { type Language, SETUP_STEPS, type SetupStep } from "../../shared/settings.ts";
import { Button, ChoiceGroup, FOCUS, PageHeader } from "@applycalm/ui";
import { useParts } from "../settings/parts.ts";
import { count } from "../format.ts";
import { AppFrame } from "../frame/AppFrame.tsx";
import { PageAddressContext } from "../frame/page-address.ts";
import { useLocale } from "../i18n.ts";
import { screenLanguages } from "../language-names.ts";
import type { SettingsState } from "../use-settings.ts";
import { AddCvs } from "./AddCvs.tsx";
import { ChooseAi } from "./ChooseAi.tsx";
import { Preferences } from "./Preferences.tsx";
import { StepHeadingContext, StepNoteContext } from "./Step.tsx";
import { routeOf, stepAfter, stepIn } from "./steps.ts";
import { Welcome } from "./Welcome.tsx";

interface SetupScreenProps {
  readonly route: string;
  readonly state: SettingsState;
}

function stepName(t: TFunction, step: SetupStep): string {
  const names: Record<SetupStep, string> = {
    welcome: t("setup.step.welcome"),
    ai: t("setup.step.ai"),
    cvs: t("setup.step.cvs"),
    preferences: t("setup.step.preferences"),
  };
  return names[step];
}

interface StepListProps {
  readonly current: SetupStep;
  readonly onPick: (step: SetupStep) => void;
}

/** The steps, each of which the person can go to at any time. */
function StepList({ current, onPick }: StepListProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <nav aria-label={t("setup.steps")} className="w-44 shrink-0">
      <ol className="flex flex-col gap-0.5">
        {SETUP_STEPS.map((step, index) => (
          <li key={step}>
            <button
              type="button"
              aria-current={step === current ? "step" : undefined}
              onClick={() => onPick(step)}
              className={`flex h-9 w-full items-center gap-3 rounded-control px-3 text-start text-body text-ink hover:bg-lit/60 aria-[current=step]:bg-lit aria-[current=step]:font-medium ${FOCUS}`}
            >
              <span className="w-3 shrink-0 text-small tabular-nums">
                {count(index + 1, locale)}
              </span>
              <span className="min-w-0 truncate">{stepName(t, step)}</span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function LanguageChoice({ state: { settings, choose } }: { readonly state: SettingsState }) {
  const { t } = useTranslation();
  return (
    <ChoiceGroup<Language>
      hideLabel
      label={t("settings.language.label")}
      value={settings.language}
      choices={screenLanguages()}
      onChange={(language) => choose({ language })}
    />
  );
}

/** Moves the focus to the step's heading as the person goes from one step to another. */
function useStepFocus(step: SetupStep) {
  const heading = useRef<HTMLHeadingElement>(null);
  const last = useRef(step);
  useEffect(() => {
    if (last.current === step) return;
    last.current = step;
    heading.current?.focus();
  }, [step]);
  return heading;
}

/**
 * The steps a new data folder opens on, and Settings opens again: what ApplyCalm does, an AI, the
 * person's CVs and their preferences (PRD, Journey A).
 */
export function SetupScreen({ route, state: saves }: SetupScreenProps) {
  // Only what a step here could not save, and not what failed on a page before.
  const state = useParts(saves)("setup");
  const { t } = useTranslation();
  const address = useContext(PageAddressContext);
  const step = stepIn(route);
  const heading = useStepFocus(step);
  const first = state.settings.setup !== undefined;
  const go = (next: SetupStep) => {
    // The app opens on this step again if it closes before the person is done.
    if (first) state.choose({ setup: next });
    address.go(`#${routeOf(next)}`);
  };
  const leave = () => address.go("#workspace");
  const onNext = () => {
    // A save that ends after the person went elsewhere does not bring them back.
    if (address.current() !== `#${route}`) return;
    const next = stepAfter(step);
    if (next === undefined) leave();
    else go(next);
  };
  // The other two steps say it beside the choices they save.
  const note =
    state.saveFailed && (step === "welcome" || step === "cvs") ? (
      <p role="alert" className="basis-full text-small text-danger">
        {t("settings.saveFailed")}
      </p>
    ) : null;
  return (
    <AppFrame screen={route} current={undefined} state={state}>
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader title={t("setup.title")}>
          {/* A person who cannot read the first page changes its language before anything else. */}
          {step === "welcome" ? <LanguageChoice state={state} /> : null}
          <Button size="small" onClick={leave}>
            {first ? t("setup.leave") : t("setup.close")}
          </Button>
        </PageHeader>
        {/* What the keyboard reaches scrolls clear of the step's buttons, which stay at the foot. */}
        <div className="relative min-h-0 flex-1 scroll-pb-28 overflow-y-auto">
          <div className="mx-auto flex max-w-4xl items-start gap-10 px-6 py-6">
            <StepList current={step} onPick={go} />
            <StepHeadingContext value={heading}>
              <StepNoteContext value={note}>
                <div key={step} className="flex min-w-0 flex-1 flex-col gap-6">
                  {step === "welcome" ? <Welcome onNext={onNext} /> : null}
                  {step === "ai" ? <ChooseAi state={state} onNext={onNext} /> : null}
                  {step === "cvs" ? <AddCvs state={state} onNext={onNext} /> : null}
                  {step === "preferences" ? <Preferences state={state} onDone={onNext} /> : null}
                </div>
              </StepNoteContext>
            </StepHeadingContext>
          </div>
        </div>
      </div>
    </AppFrame>
  );
}
