// The questions of Your turn: each that several forms ask once, for all of them, and then the own
// questions of each application. The one in hand stays until it waits no more.
import { Button, FieldSet } from "@applycalm/ui";
import { MessagesSquare } from "lucide-react";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import type { AskedQuestion } from "../../shared/asked-questions.ts";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { ReadFailed } from "../ReadFailed.tsx";
import { type OneByOneProps, Place } from "./OneByOne.tsx";
import {
  applicationOf,
  askKey,
  type Hand,
  handOf,
  type OwnStep,
  type PersonSet,
  type QuestionStep,
  sameHand,
  staleOf,
  stepFor,
  stepsOf,
  togetherId,
  withoutStale,
} from "./question-steps.ts";
import { bringUp } from "./next-card.ts";
import { sharedDrafts, usePersonSet, useWithFiles } from "./shared-drafts.ts";
import { SharedQuestion } from "./SharedQuestion.tsx";
import { useAside } from "./aside.ts";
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

/**
 * The questions that count now: those of a row on the page that have no answer yet. One that a shared
 * answer was begun for stays with it, also where an employer that came to wait took its key.
 */
function useOpen(
  { rows, all, shared }: Pick<StepsProps, "rows" | "all" | "shared">,
  { begunFor }: PersonSet,
) {
  const begun = new Map(
    [...begunFor].flatMap(([same, seen]) => [...seen].map((key) => [key, same])),
  );
  // While an answer is on its way the page stays as it was, so nothing goes from under the person.
  const asked = shared.sending?.asked ?? all.questions;
  const here = new Set(rows.map(({ id }) => id));
  // One that was put aside has no row, so it is in no step and gets no answer unseen.
  const listed = asked.filter(({ application }) => here.has(application));
  const withFiles = useWithFiles(listed);
  const questions = listed
    .filter((one) => !shared.over.has(askKey(one)))
    .map(({ same: read, ...one }) => {
      const same = begun.get(askKey(one)) ?? read;
      return same === undefined || withFiles.has(askKey(one)) ? one : { ...one, same };
    });
  // The list has an application a moment longer than its last question.
  const done = (id: string) => {
    const own = listed.filter(({ application }) => application === id);
    return own.length > 0 && own.every((one) => shared.over.has(askKey(one)));
  };
  const applications = rows.map(({ id }) => id).filter((id) => all.read.has(id) && !done(id));
  const [aside, open] = [useAside(), new Set(questions.map(askKey))];
  const isOver = (key: string): boolean => {
    const application = applicationOf(key);
    if (!here.has(application)) return !aside(application);
    return all.read.has(application) && !open.has(key);
  };
  return { questions, applications, isOver };
}

const NONE: ReturnType<typeof staleOf> = new Set();

/** What had ended when the page opened, found once the questions are known, as a read can fail. */
function useStale(read: () => typeof NONE, known: boolean): typeof NONE {
  const [stale, setStale] = useState<typeof NONE>();
  if (stale !== undefined || !known) return stale ?? NONE;
  const now = read();
  setStale(now);
  return now;
}

function Steps({ rows, all, again, asked, ask, shared, waiting, ...rest }: StepsProps) {
  const { t } = useTranslation();
  const begun = usePersonSet();
  const part = useRef<HTMLDivElement>(null);
  const { questions, applications, isOver } = useOpen({ rows, all, shared }, begun);
  const { round, sending } = shared;
  const retrying = shared.retrying !== undefined;
  // What ended while the page was closed is no card in hand, so its words go to no new form.
  const stale = useStale(() => staleOf(begun, isOver), !all.failed && sending === undefined);
  const set = withoutStale(begun, stale);
  const hand = useHand({ applications, questions, set, asked, ask, round });
  const { steps, now, move } = hand;
  useLayoutEffect(() => {
    if (all.failed || sending !== undefined) return;
    const along = steps.flatMap((step) => (step.kind === "together" ? step.to.map(askKey) : []));
    const same = now?.step.kind === "together" ? now.step.same : "";
    const held = begun.begunFor.has(same) && !set.begunFor.has(same) ? "" : same;
    sharedDrafts.settle(isOver, new Set(along), held);
  });
  useNextCard(part, { id: now?.step.id, round, steps });
  const failed = all.failed ? <ReadFailed words={t("turn.together.unread")} again={again} /> : null;
  if (now === undefined) return failed;
  const { step } = now;
  // A stale draft stands in the field until the effect above drops it, and the card is new then. It
  // is new after an answer too, as the field would show the words that went out.
  const drops = (same: string) => begun.begunFor.has(same) !== set.begunFor.has(same);
  const row = rows.find(({ id }) => id === step.id);
  return (
    <div ref={part} className="flex flex-col gap-4">
      {failed}
      {steps.length === 1 ? null : (
        <Place
          cards
          at={now.hand.at}
          total={steps.length}
          off={sending !== undefined || retrying}
          onMove={move}
        />
      )}
      {step.kind === "together" ? (
        <SharedQuestion
          key={`${step.id} ${String(round)} ${String(drops(step.same))}`}
          step={step}
          rows={rows}
          seen={now.hand.showed ?? new Set()}
          done={sending?.done}
          retrying={retrying}
          send={(text, save) =>
            shared.send(step.same, step.to, { text, save }, { waiting, asked: questions })
          }
        />
      ) : row === undefined ? null : (
        // What the person changes while an answer goes again would go with that one, unsent.
        <FieldSet key={step.id} off={retrying}>
          <Own {...{ row, step, questions }} onTogether={hand.together} {...rest} />
        </FieldSet>
      )}
    </div>
  );
}

export function Questions(props: QuestionsProps) {
  const { asked, again } = useAsked(props.rows.map(({ id }) => id));
  return asked === undefined ? <Reading /> : <Steps {...props} all={asked} again={again} />;
}
