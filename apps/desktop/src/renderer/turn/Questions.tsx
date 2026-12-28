// The questions of Your turn: each that several forms ask once, for all of them, and then the own
// questions of each application. The one in hand stays until it waits no more.
import { Button } from "@applycalm/ui";
import { MessagesSquare } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AskedQuestion } from "../../shared/asked-questions.ts";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { type OneByOneProps, Place } from "./OneByOne.tsx";
import {
  askKey,
  type Hand,
  handOf,
  type OwnStep,
  type PersonSet,
  type QuestionStep,
  sameHand,
  stepFor,
  stepsOf,
  togetherId,
} from "./question-steps.ts";
import { hasFiles, type SharedDraft, sharedDrafts, useSharedDrafts } from "./shared-drafts.ts";
import { SharedQuestion } from "./SharedQuestion.tsx";
import { Reading, TurnJob } from "./TurnJob.tsx";
import { type Asked, useAsked } from "./use-asked.ts";
import type { SharedAnswers } from "./use-shared-answers.ts";

interface QuestionsProps extends Omit<OneByOneProps, "kind"> {
  readonly shared: SharedAnswers;
  /** Every application that waits, which the page keeps as it is while an answer is sent. */
  readonly waiting: OneByOneProps["rows"];
}

/** The step in hand, with what led there and after which answer it came up. */
interface Held {
  readonly ask: string;
  readonly round: number;
  readonly hand: Hand;
}

interface HandWith {
  readonly applications: readonly string[];
  readonly questions: readonly AskedQuestion[];
  readonly set: PersonSet;
  readonly asked: string | undefined;
  readonly ask: string;
  readonly round: number;
}

/** The steps now and the one in hand, which only the person or an answer changes. */
function useHand({ applications, questions, set, asked, ask, round }: HandWith) {
  const [held, setHeld] = useState<Held>();
  const from = (): Hand | undefined => {
    if (held?.ask !== ask) {
      const step = stepFor(stepsOf(applications, questions, set, undefined), asked);
      return step && { id: step.id, at: 0 };
    }
    // After an answer its place stays, and what stands there is a new step.
    return held.round === round ? held.hand : { id: "", at: held.hand.at };
  };
  const last = from();
  const steps = stepsOf(applications, questions, set, last);
  const now = handOf(steps, set, last);
  const settled = held?.ask === ask && held.round === round;
  if (now !== undefined && !(settled && sameHand(held.hand, now.hand)))
    setHeld({ ask, round, hand: now.hand });
  const move = (at: number) => {
    const next = steps[at];
    if (next !== undefined) setHeld({ ask, round, hand: { id: next.id, at } });
  };
  const together = (same: string) =>
    setHeld({ ask, round, hand: { id: togetherId(same), at: now?.hand.at ?? 0 } });
  return { steps, now, move, together };
}

/**
 * Gives the words of a shared answer to the one form that is left with its question, as each such
 * question has its own card again.
 */
function useLeftWords(
  steps: readonly QuestionStep[],
  questions: readonly AskedQuestion[],
  { drafts, set }: ReturnType<typeof useSharedDrafts>,
) {
  useEffect(() => {
    for (const [same, draft] of drafts) {
      if (steps.some((step) => step.kind === "together" && step.same === same)) continue;
      const left = questions.filter((ask) => ask.same === same);
      const along = left.filter((ask) => set.ticks.get(askKey(ask)) ?? draft.seen.has(askKey(ask)));
      const [only] = along;
      // With every tick taken out the words wait for one to come back.
      if (left.length > 1 && only === undefined) continue;
      if (only !== undefined) sharedDrafts.alone(only, draft);
      sharedDrafts.drop(same);
    }
  });
}

interface AlsoAskedProps {
  readonly ask: AskedQuestion;
  readonly others: readonly AskedQuestion[];
  readonly onTogether: () => void;
}

/** Under a question on a form's own card: how many others ask it, and the way to one answer. */
function AlsoAsked({ ask, others, onTogether }: AlsoAskedProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const n = count(others.length, locale);
  return (
    <div
      data-part="also-asked"
      className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4"
    >
      <p className="text-small text-pretty text-ink-muted">
        {t("turn.together.alsoAsked", { count: others.length, n })}
      </p>
      <Button
        size="small"
        icon={MessagesSquare}
        onClick={() => {
          sharedDrafts.together(ask, [ask, ...others]);
          onTogether();
        }}
      >
        {t("turn.together.answer")}
      </Button>
    </div>
  );
}

interface OwnProps extends Pick<QuestionsProps, "opens" | "answers" | "state"> {
  readonly row: QuestionsProps["rows"][number];
  readonly step: OwnStep;
  readonly questions: readonly AskedQuestion[];
  readonly onTogether: (same: string) => void;
}

/** An application's own card, without what a shared one asks. */
function Own({ row, step, questions, onTogether, ...rest }: OwnProps) {
  const beside = (number: number): ReactNode => {
    const others = step.alsoAsked.get(number);
    const ask = questions.find((one) => one.application === row.id && one.number === number);
    if (others === undefined || ask?.same === undefined) return null;
    const { same } = ask;
    return <AlsoAsked ask={ask} others={others} onTogether={() => onTogether(same)} />;
  };
  return <TurnJob row={row} kind="questions" hides={step.hides} beside={beside} {...rest} />;
}

interface StepsProps extends QuestionsProps {
  readonly all: Asked;
}

function Steps({ rows, all, asked, ask, shared, waiting, ...rest }: StepsProps) {
  const known = useSharedDrafts();
  // While an answer is on its way the page stays as it was, so nothing goes from under the person.
  const read = shared.sending?.asked ?? all.questions;
  const questions = read
    .filter((one) => !shared.over.has(askKey(one)))
    .map(({ same, ...one }) => (same === undefined || hasFiles(one) ? one : { ...one, same }));
  // The list has an application a moment longer than its last question.
  const done = (id: string) => {
    const own = read.filter(({ application }) => application === id);
    return own.length > 0 && own.every((one) => shared.over.has(askKey(one)));
  };
  const applications = rows.map(({ id }) => id).filter((id) => all.read.has(id) && !done(id));
  const hand = useHand({
    applications,
    questions,
    set: known.set,
    asked,
    ask,
    round: shared.round,
  });
  const { steps, now, move } = hand;
  useLeftWords(steps, questions, known);
  if (now === undefined) return null;
  const { step } = now;
  const row = rows.find(({ id }) => id === step.id);
  const draft: SharedDraft | undefined =
    step.kind === "together" ? known.drafts.get(step.same) : undefined;
  return (
    <>
      {steps.length === 1 ? null : <Place at={now.hand.at} total={steps.length} onMove={move} />}
      {step.kind === "together" ? (
        <SharedQuestion
          key={step.id}
          step={step}
          rows={rows}
          draft={draft}
          seen={now.hand.showed ?? new Set()}
          sending={shared.sending !== undefined}
          send={(text, save) =>
            shared.send(step.same, step.to, { text, save }, { waiting, asked: questions })
          }
        />
      ) : row === undefined ? null : (
        <Own key={step.id} {...{ row, step, questions }} onTogether={hand.together} {...rest} />
      )}
    </>
  );
}

export function Questions(props: QuestionsProps) {
  const asked = useAsked(props.rows.map(({ id }) => id));
  return asked === undefined ? <Reading /> : <Steps {...props} all={asked} />;
}
