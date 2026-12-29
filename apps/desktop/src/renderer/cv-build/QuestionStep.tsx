// One question at a time, which the person answers in their own words or skips.
import { Button, TextField } from "@applycalm/ui";
import { ArrowRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ANSWER_MAX, type BuildAsk, type BuildState } from "../../shared/cv-build.ts";
import { count } from "../format.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import { nameOfLanguage } from "../language-names.ts";
import { useAskWords } from "./ask-words.ts";
import { askKey, dropUnsent, keepUnsent, unsentFor } from "./unsent.ts";
import type { BuildSteps } from "./use-build.ts";

interface QuestionStepProps {
  readonly at: number;
  readonly asks: readonly BuildAsk[];
  readonly cv: BuildState["cv"];
  readonly steps: BuildSteps;
}

interface AskedProps {
  readonly at: number;
  readonly all: number;
  readonly question: string;
  readonly why: string;
}

/** The question, which takes the focus as it comes. */
function Asked({ at, all, question, why }: AskedProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <div className="flex flex-col gap-1">
      <p className="text-small text-ink-muted tabular-nums">
        {t("cvBuild.asks.count", {
          at: count(at + 1, locale),
          all: count(all, locale),
        })}
      </p>
      <h2
        ref={heading}
        id="build-question"
        tabIndex={-1}
        dir="auto"
        className="text-heading font-medium text-pretty outline-none"
      >
        {question}
      </h2>
      <p dir="auto" className="text-body text-pretty text-ink-muted empty:hidden">
        {why}
      </p>
    </div>
  );
}

interface PressesProps {
  readonly at: number;
  /** What the answers not sent are kept by. */
  readonly asked: string;
  readonly written: string;
  /** Every other question was reached. */
  readonly last: boolean;
  readonly steps: BuildSteps;
}

function Presses({ at, asked, written, last, steps: { run, busy } }: PressesProps) {
  const { t } = useTranslation();
  const goes = async (answer: string | null) => {
    // One that failed on its way is still what the person wrote.
    if (await run(() => window.applycalm.answerCvBuild({ at, answer }))) dropUnsent(asked);
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        kind="main"
        icon={ArrowRight}
        pointing
        disabled={busy || written === ""}
        onClick={() => void goes(written)}
      >
        {last ? t("cvBuild.asks.last") : t("cvBuild.asks.next")}
      </Button>
      <Button disabled={busy} onClick={() => void goes(null)}>
        {t("cvBuild.asks.skip")}
      </Button>
      {at === 0 ? null : (
        <Button
          kind="plain"
          disabled={busy}
          onClick={() => void run(() => window.applycalm.backInCvBuild(at - 1))}
        >
          {t("cvBuild.asks.back")}
        </Button>
      )}
    </div>
  );
}

export function QuestionStep({ at, asks, cv, steps }: QuestionStepProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const wordsOf = useAskWords();
  const ask = asks[at];
  const asked = ask === undefined ? "" : askKey(ask);
  const [before] = useState(() => unsentFor(asked) ?? ask?.answer ?? "");
  const [answer, setAnswer] = useState(before);
  if (ask === undefined) return null;
  const { question, why } = wordsOf(ask);
  const last = asks.every((one, place) => place === at || one.answer !== undefined);
  // The import copies the words as they are, so an answer in another language would stay in it.
  const other = cv !== null && cv.language.toLowerCase().split("-")[0] !== language;
  return (
    <section
      aria-labelledby="build-question"
      data-part="cv-question"
      className="flex flex-col gap-4"
    >
      <Asked {...{ at, question, why }} all={asks.length} />
      <TextField
        label={t("cvBuild.asks.answer")}
        multiline
        rows={6}
        maxLength={ANSWER_MAX}
        defaultValue={before}
        description={
          other
            ? t("cvBuild.asks.language", { language: nameOfLanguage(cv.language, language) })
            : t("cvBuild.asks.hint")
        }
        onChange={(text) => {
          keepUnsent(asked, text);
          setAnswer(text);
        }}
      />
      <Presses {...{ at, asked, steps, last }} written={answer.trim()} />
    </section>
  );
}
