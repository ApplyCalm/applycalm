// The answers before they go to the agent, each with a way to change it.
import { Button, ContentText } from "@applycalm/ui";
import { Pencil, WandSparkles } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { BuildAsk } from "../../shared/cv-build.ts";
import { useImportPick } from "../cv-import/ImportAgent.tsx";
import type { SettingsState } from "../use-settings.ts";
import { useAskWords } from "./ask-words.ts";
import { ImportOpen } from "./ImportOpen.tsx";
import { SaysPhone } from "./SaysPhone.tsx";
import type { BuildSteps } from "./use-build.ts";
import { useGoesTo } from "./use-goes-to.ts";
import { useSend } from "./use-send.ts";
import { WhoGets } from "./WhoGets.tsx";

interface AnswersStepProps {
  readonly state: SettingsState;
  readonly asks: readonly BuildAsk[];
  /** The CV they add to is saved already. */
  readonly adds: boolean;
  readonly steps: BuildSteps;
}

function Answered({ asks, steps }: Pick<AnswersStepProps, "asks" | "steps">) {
  const { t } = useTranslation();
  const wordsOf = useAskWords();
  return (
    <ul className="flex flex-col divide-y divide-line rounded-card border border-line bg-raised">
      {asks.map((ask, at) => {
        const { question } = wordsOf(ask);
        return (
          // Two questions can be asked in the same words.
          <li key={`${at} ${question}`} className="flex items-start gap-4 px-4 py-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p dir="auto" className="text-small text-ink-muted">
                {question}
              </p>
              {typeof ask.answer === "string" ? (
                <ContentText className="text-body wrap-anywhere whitespace-pre-wrap">
                  <SaysPhone text={ask.answer} />
                </ContentText>
              ) : (
                <p className="text-body">{t("cvBuild.answers.skipped")}</p>
              )}
            </div>
            <Button
              kind="plain"
              size="small"
              icon={Pencil}
              disabled={steps.busy}
              aria-label={t("cvBuild.answers.editOf", { question })}
              onClick={() => void steps.run(() => window.applycalm.backInCvBuild(at))}
            >
              {t("cvBuild.answers.edit")}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

export function AnswersStep({ state, asks, adds, steps }: AnswersStepProps) {
  const { t } = useTranslation();
  const pick = useImportPick(state);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const goesTo = useGoesTo(state.settings);
  const none = !asks.some(({ answer }) => typeof answer === "string");
  const { send, held } = useSend(state, steps);
  return (
    <section aria-labelledby="build-answers" className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h2
          ref={heading}
          id="build-answers"
          tabIndex={-1}
          className="text-heading font-medium outline-none"
        >
          {t("cvBuild.answers.title")}
        </h2>
        <p className="text-body text-pretty text-ink-muted">
          {none ? t("cvBuild.answers.none") : t("cvBuild.answers.text")}
        </p>
      </div>
      <Answered asks={asks} steps={steps} />
      {none ? null : (
        <>
          <WhoGets {...{ state, pick }} first={!adds} />
          {held ? <ImportOpen /> : null}
          <div className="flex flex-col items-start gap-2">
            <Button
              kind="main"
              icon={WandSparkles}
              disabled={steps.busy || pick.saving}
              onClick={send}
            >
              {adds ? t("cvBuild.answers.send") : t("cvBuild.answers.make")}
            </Button>
            {adds ? null : <p className="text-small text-pretty text-ink-muted">{goesTo}</p>}
          </div>
        </>
      )}
    </section>
  );
}
