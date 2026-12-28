// One answer sent to several forms, one after another by the call of a question's own card. Each is
// read back, so the page says of every form what came of it, and one that failed stops no other.
import { useCallback, useRef, useState } from "react";
import type { AskedQuestion } from "../../shared/asked-questions.ts";
import type { JobView, QuestionAnswer } from "../../shared/job.ts";
import type { WaitingJob } from "../frame/waiting-now.ts";
import { unansweredQuestions } from "../workspace/live-questions.ts";
import { plainChoice } from "@applycalm/core/same-question";
import { askKey } from "./question-steps.ts";
import { ownWords, sharedDrafts } from "./shared-drafts.ts";

/** What the agent does once a form has its answer. "more" is another question of that form. */
export type AfterAnswer = "goesOn" | "waits" | "more" | "nothing";

export type AnswerCame =
  | { readonly how: "kept"; readonly next: AfterAnswer; readonly saved: boolean }
  | { readonly how: "already" | "gone" | "unread" | "failed" };

export interface SharedAnswer {
  readonly text: string;
  readonly save: boolean;
}

/** What came of the answer for one form. */
export interface FormCame {
  readonly row: WaitingJob;
  readonly ask: AskedQuestion;
  readonly came: AnswerCame;
  readonly given: SharedAnswer;
}

interface Calls {
  readonly answerQuestion: (answer: QuestionAnswer) => Promise<void>;
  readonly getJob: (application: string) => Promise<JobView>;
}

/** The answer in the form's own spelling, where it is one of its choices. */
const wordsFor = ({ options = [] }: AskedQuestion, text: string): string =>
  options.find((option) => plainChoice(option) === plainChoice(text)) ?? text;

function nextOf(view: JobView): AfterAnswer {
  if (unansweredQuestions(view).size > 0) return "more";
  if (view.waitsInLine) return "waits";
  return view.goingOn || view.working ? "goesOn" : "nothing";
}

/** Sends the answer to one form and reads what it kept. The causes go to the developer console. */
export async function answeredForm(
  calls: Calls,
  ask: AskedQuestion,
  { text, save }: SharedAnswer,
): Promise<AnswerCame> {
  const { application, number } = ask;
  const words = wordsFor(ask, text);
  let sent = true;
  try {
    await calls.answerQuestion({ application, number, text: words, save });
  } catch (error) {
    console.error(error);
    sent = false;
  }
  try {
    const view = await calls.getJob(application);
    const answer = view.runs
      .flatMap(({ events }) => events)
      .find((event) => event.kind === "answer" && event.number === number);
    if (answer?.kind === "answer")
      return answer.text === words
        ? { how: "kept", next: nextOf(view), saved: answer.saved }
        : { how: "already" };
    return { how: unansweredQuestions(view).has(number) ? "failed" : "gone" };
  } catch (error) {
    console.error(error);
    return { how: sent ? "unread" : "failed" };
  }
}

/** Whether one of `forms` saved the answer for later applications. */
export const savedBy = (forms: readonly { readonly came: AnswerCame }[]): boolean =>
  forms.some(({ came }) => came.how === "kept" && came.saved);

/** Sends the answer to each of `to`, and saves it for later with the first that keeps it. */
export async function answeredAll(
  calls: Calls,
  to: readonly AskedQuestion[],
  { text, save }: SharedAnswer,
): Promise<readonly { readonly ask: AskedQuestion; readonly came: AnswerCame }[]> {
  const all: { readonly ask: AskedQuestion; readonly came: AnswerCame }[] = [];
  for (const ask of to) {
    all.push({ ask, came: await answeredForm(calls, ask, { text, save: save && !savedBy(all) }) });
  }
  return all;
}

/** The page as it stood when the answer was sent, which stays until every form has it. */
export interface Standing {
  readonly waiting: readonly WaitingJob[];
  readonly asked: readonly AskedQuestion[];
}

export interface SharedAnswers {
  readonly sending: Standing | undefined;
  /** The questions that wait no more, by askKey, which the next read leaves out. */
  readonly over: ReadonlySet<string>;
  /** How many shared answers were sent, as another step follows each. */
  readonly round: number;
  readonly send: (
    same: string,
    to: readonly AskedQuestion[],
    given: SharedAnswer,
    standing: Standing,
  ) => void;
  /** The form whose answer is on its way once more, by askKey. */
  readonly retrying: string | undefined;
  readonly retry: (form: FormCame, all: readonly FormCame[]) => void;
}

const waitsStill = ({ came: { how } }: Pick<FormCame, "came">) => how === "failed";

/** Leaves a failed answer where the person finds it: on the shared card, or on the form's own. */
export function keepsFailed(same: string, forms: readonly FormCame[]) {
  sharedDrafts.answered(forms.filter((form) => !waitsStill(form)).map(({ ask }) => ask));
  const failed = forms.filter(waitsStill);
  const [only] = failed;
  // Once it is saved for later, a form left over asks for that no more.
  const saved = savedBy(forms);
  if (failed.length > 1) {
    if (saved) sharedDrafts.draft(same, new Set(), { save: false });
    return;
  }
  if (only !== undefined) {
    const { text, save } = only.given;
    sharedDrafts.alone(only.ask, { text, save: save && !saved });
  }
  sharedDrafts.drop(same);
}

/** Sends the answers, and gives `tell` what came of each form. */
export function useSharedAnswers(tell: (forms: readonly FormCame[]) => void): SharedAnswers {
  const busy = useRef(false);
  const [sending, setSending] = useState<Standing>();
  const [retrying, setRetrying] = useState<string>();
  const [over, setOver] = useState<ReadonlySet<string>>(new Set());
  const [round, setRound] = useState(0);
  const ended = useCallback(
    (forms: readonly FormCame[], told: readonly FormCame[]) => {
      const done = forms.filter((form) => !waitsStill(form)).map(({ ask }) => askKey(ask));
      setOver((now) => new Set([...now, ...done]));
      tell(told);
      busy.current = false;
    },
    [tell],
  );
  const send = async (...[same, to, given, standing]: Parameters<SharedAnswers["send"]>) => {
    if (busy.current || to.length === 0) return;
    busy.current = true;
    setSending(standing);
    const rows = new Map(standing.waiting.map((row) => [row.id, row]));
    const came = await answeredAll(window.applycalm, to, given);
    const forms = came.flatMap((one): FormCame[] => {
      const row = rows.get(one.ask.application);
      return row === undefined ? [] : [{ ...one, row, given }];
    });
    keepsFailed(same, forms);
    setSending(undefined);
    setRound((now) => now + 1);
    ended(forms, forms);
  };
  const retry = async (...[form, all]: Parameters<SharedAnswers["retry"]>) => {
    if (busy.current) return;
    busy.current = true;
    setRetrying(askKey(form.ask));
    const { ask } = form;
    const saved = savedBy(all);
    // The form's own card has the words by now, and the person can have changed them there.
    const text = (ownWords(ask) ?? form.given.text).trim();
    const given = { text, save: form.given.save && !saved };
    const again = { ...form, given, came: await answeredForm(window.applycalm, ask, given) };
    if (!waitsStill(again)) sharedDrafts.answered([ask]);
    setRetrying(undefined);
    ended(
      [again],
      all.map((one) => (one.ask === ask ? again : one)),
    );
  };
  return {
    sending,
    over,
    round,
    send: (...given) => void send(...given),
    retrying,
    retry: (...form) => void retry(...form),
  };
}
