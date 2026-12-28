// The questions of Your turn: each that several forms ask once, for all of them, and then the own
// questions of each application. The one in hand stays until it waits no more.
import { Button } from "@applycalm/ui";
import { MessagesSquare } from "lucide-react";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AskedQuestion } from "../../shared/asked-questions.ts";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { ReadFailed } from "../ReadFailed.tsx";
import { type OneByOneProps, Place } from "./OneByOne.tsx";
import {
  applicationOf,
  askKey,
  goesAlong,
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
import { bringUp } from "./next-card.ts";
import {
  ownWords,
  type SharedDraft,
  sharedDrafts,
  useSharedDrafts,
  useWithFiles,
} from "./shared-drafts.ts";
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
 * question has its own card again. Where that card has words of its own, the shared one stays
 * (question-steps.ts), so nothing is dropped but what a form is known to ask no more.
 */
function useLeftWords(
  steps: readonly QuestionStep[],
  { questions, read, failed }: Asked,
  { drafts, set }: ReturnType<typeof useSharedDrafts>,
) {
  useEffect(() => {
    if (failed) return;
    const open = new Set(questions.map(askKey));
    const isOver = (key: string) => read.has(applicationOf(key)) && !open.has(key);
    for (const [same, draft] of drafts) {
      if (steps.some((step) => step.kind === "together" && step.same === same)) continue;
      const left = questions.filter((ask) => ask.same === same);
      const only = left.find((ask) => goesAlong(ask, set));
      // One that was put aside is not read, and its words wait for it. So they do for a tick.
      const over = left.length === 0 && [...draft.seen].every(isOver);
      if (only !== undefined && ownWords(only) === undefined) sharedDrafts.alone(only, draft);
      if (only !== undefined || over) sharedDrafts.drop(same);
    }
  });
}

/**
 * Brings the card that came up in place of an answered one into sight with its question, and gives
 * it the focus. The way there by Previous and Next leaves both as they are.
 */
function useNextCard(
  part: RefObject<HTMLElement | null>,
  { id, round, steps }: { id: string | undefined; round: number; steps: readonly QuestionStep[] },
) {
  const before = useRef({ id, round });
  useEffect(() => {
    const last = before.current;
    before.current = { id, round };
    const sent = last.round !== round;
    const gone = last.id !== undefined && !steps.some((step) => step.id === last.id);
    if (part.current !== null && id !== undefined && (sent || gone)) bringUp(part.current, sent);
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
  /** Reads the questions once more. */
  readonly again: () => Promise<void>;
}

/** The questions that count now: those of a row on the page that have no answer yet. */
function useOpen({ rows, all, shared }: Pick<StepsProps, "rows" | "all" | "shared">) {
  // While an answer is on its way the page stays as it was, so nothing goes from under the person.
  const read = shared.sending?.asked ?? all.questions;
  const here = new Set(rows.map(({ id }) => id));
  // One that was put aside has no row, so it is in no step and gets no answer unseen.
  const listed = read.filter(({ application }) => here.has(application));
  const withFiles = useWithFiles(listed);
  const questions = listed
    .filter((one) => !shared.over.has(askKey(one)))
    .map(({ same, ...one }) =>
      same === undefined || withFiles.has(askKey(one)) ? one : { ...one, same },
    );
  // The list has an application a moment longer than its last question.
  const done = (id: string) => {
    const own = listed.filter(({ application }) => application === id);
    return own.length > 0 && own.every((one) => shared.over.has(askKey(one)));
  };
  const applications = rows.map(({ id }) => id).filter((id) => all.read.has(id) && !done(id));
  return { questions, applications };
}

function Steps({ rows, all, again, asked, ask, shared, waiting, ...rest }: StepsProps) {
  const { t } = useTranslation();
  const known = useSharedDrafts();
  const part = useRef<HTMLDivElement>(null);
  const { questions, applications } = useOpen({ rows, all, shared });
  const { round, sending } = shared;
  const hand = useHand({ applications, questions, set: known.set, asked, ask, round });
  const { steps, now, move } = hand;
  useLeftWords(steps, { ...all, questions }, known);
  useNextCard(part, { id: now?.step.id, round, steps });
  if (now === undefined) return null;
  const { step } = now;
  const row = rows.find(({ id }) => id === step.id);
  const draft: SharedDraft | undefined =
    step.kind === "together" ? known.drafts.get(step.same) : undefined;
  return (
    <div ref={part} className="flex flex-col gap-4">
      {all.failed ? <ReadFailed words={t("turn.together.unread")} again={again} /> : null}
      {steps.length === 1 ? null : (
        <Place
          cards
          at={now.hand.at}
          total={steps.length}
          off={sending !== undefined}
          onMove={move}
        />
      )}
      {step.kind === "together" ? (
        <SharedQuestion
          key={step.id}
          step={step}
          rows={rows}
          draft={draft}
          seen={now.hand.showed ?? new Set()}
          done={sending?.done}
          retrying={shared.retrying !== undefined}
          send={(text, save) =>
            shared.send(step.same, step.to, { text, save }, { waiting, asked: questions })
          }
        />
      ) : row === undefined ? null : (
        <Own key={step.id} {...{ row, step, questions }} onTogether={hand.together} {...rest} />
      )}
    </div>
  );
}

export function Questions(props: QuestionsProps) {
  const { asked, again } = useAsked(props.rows.map(({ id }) => id));
  return asked === undefined ? <Reading /> : <Steps {...props} all={asked} again={again} />;
}
