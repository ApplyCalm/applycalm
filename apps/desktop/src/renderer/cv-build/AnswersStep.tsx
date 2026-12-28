// The answers before they go to the agent, each with a way to change it.
import { Button, ContentText } from "@applycalm/ui";
import { Pencil, WandSparkles } from "lucide-react";
import { use, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { BuildAsk } from "../../shared/cv-build.ts";
import { defaultAgent } from "../../shared/fallback.ts";
import { ImportAgent, useImportPick } from "../cv-import/ImportAgent.tsx";
import { PageAddressContext } from "../frame/page-address.ts";
import type { SettingsState } from "../use-settings.ts";
import { useAskWords } from "./ask-words.ts";
import type { BuildSteps } from "./use-build.ts";
import { useGoesTo } from "./use-goes-to.ts";

interface AnswersStepProps {
  readonly state: SettingsState;
  readonly asks: readonly BuildAsk[];
  readonly steps: BuildSteps;
}

function Answered({ asks, steps }: Omit<AnswersStepProps, "state">) {
  const { t } = useTranslation();
  const wordsOf = useAskWords();
  return (
    <ul className="flex flex-col divide-y divide-line rounded-card border border-line bg-raised">
      {asks.map((ask, at) => {
        const { question } = wordsOf(ask);
        return (
          <li key={question} className="flex items-start gap-4 px-4 py-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p dir="auto" className="text-small text-ink-muted">
                {question}
              </p>
              {typeof ask.answer === "string" ? (
                <ContentText className="text-body wrap-anywhere whitespace-pre-wrap">
                  {ask.answer}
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

export function AnswersStep({ state, asks, steps }: AnswersStepProps) {
  const { t } = useTranslation();
  const address = use(PageAddressContext);
  const pick = useImportPick(state);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const goesTo = useGoesTo(state.settings);
  const none = !asks.some(({ answer }) => typeof answer === "string");
  const send = () =>
    void steps.run(async () => {
      if (await window.applycalm.sendCvBuild(defaultAgent(state.settings)))
        address.go("#cv/import/build");
    });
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
          <ImportAgent
            state={state}
            onPick={pick.onPick}
            name={t("cvBuild.agent")}
            applies={t("cvBuild.agentApplies")}
          />
          <div className="flex flex-col items-start gap-2">
            <Button
              kind="main"
              icon={WandSparkles}
              disabled={steps.busy || pick.saving}
              onClick={send}
            >
              {t("cvBuild.answers.send")}
            </Button>
            <p className="text-small text-pretty text-ink-muted">{goesTo}</p>
          </div>
        </>
      )}
    </section>
  );
}
