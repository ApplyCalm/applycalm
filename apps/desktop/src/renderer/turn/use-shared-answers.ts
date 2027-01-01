// One answer sent to several forms, one after another by the call of a question's own card. Each is
// read back, so the page says of every form what came of it, and one that failed stops no other.
import { useCallback, useRef, useState } from "react";
import type { AskedQuestion } from "../../shared/asked-questions.ts";
import type { JobView, QuestionAnswer } from "../../shared/job.ts";
import type { WaitingJob } from "../frame/waiting-now.ts";
import { unansweredQuestions } from "../workspace/live-questions.ts";
import { plainChoice } from "@applycalm/core/same-question";
import { askKey } from "./question-steps.ts";
import { draftOf, goesShared, notAgain, sharedDrafts, shownFor } from "./shared-drafts.ts";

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
  options.includes(text)
    ? text
    : (options.find((option) => plainChoice(option) === plainChoice(text)) ?? text);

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
    // One that was refused was given elsewhere meanwhile, as on the phone, also in the same words.
    if (answer?.kind === "answer")
      return sent && "text" in answer && answer.text === words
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

/** Sends the answer to each of `to`, tells how many are done, and saves it with the first that keeps it. */
export async function answeredAll(
  calls: Calls,
  to: readonly AskedQuestion[],
  { text, save }: SharedAnswer,
  tell: (done: number) => void = () => undefined,
): Promise<readonly { readonly ask: AskedQuestion; readonly came: AnswerCame }[]> {
  const all: { readonly ask: AskedQuestion; readonly came: AnswerCame }[] = [];
  for (const ask of to) {
    all.push({ ask, came: await answeredForm(calls, ask, { text, save: save && !savedBy(all) }) });
    tell(all.length);
  }
  return all;
}

/** The page as it stood when the answer was sent, which stays until every form has it. */
export interface Standing {
  readonly waiting: readonly WaitingJob[];
  readonly asked: readonly AskedQuestion[];
}

/** An answer on its way, and how many of its forms are done. */
export interface Sending extends Standing {
  readonly done: number;
}

export interface SharedAnswers {
  readonly sending: Sending | undefined;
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

/**
 * Leaves the words of an answer that went out for the forms that have it not: those that failed, and
 * one that was put aside. The list of what the person typed stays for a form without a tick too.
 * Without `along` they went from a form's own card, whose words may be others than those that stay.
 */
export function keepsLeft(same: string, forms: readonly FormCame[], along = true) {
  const failed = forms.filter(waitsStill);
  const [first] = failed;
  const isSaved = along && savedBy(forms);
  sharedDrafts.answered(forms.filter((form) => !waitsStill(form)).map(({ ask }) => ask));
  // The agent's draft that they sent unchanged has to stand there too, as what Try again sends.
  if (along && first !== undefined && draftOf(same)?.text === undefined) {
    const seen = new Set(failed.map(({ ask }) => askKey(ask)));
    sharedDrafts.put(same, seen, first.given.text);
    sharedDrafts.save(same, seen, first.given.save);
  }
  // Once it is saved for later, a form left over asks for that no more.
  if (isSaved && draftOf(same) !== undefined) sharedDrafts.save(same, new Set(), false);
  sharedDrafts.ends(same);
}

/** What Try again sends for the form of `ask`: the words and the choice to save that are on show. */
export function givenAgain(ask: AskedQuestion): SharedAnswer {
  const { text, save } = shownFor(ask);
  return { text: text.trim(), save };
}

/** Sends the answer on show for the form of `form` again, and leaves the words it did not use up. */
export async function sentAgain(calls: Calls, form: FormCame): Promise<FormCame> {
  const { ask } = form;
  // Read now, as the list of questions may drop the form before its answer comes back.
  const [given, along] = [givenAgain(ask), goesShared(ask)];
  const again = { ...form, given, came: await answeredForm(calls, ask, given) };
  keepsLeft(ask.same ?? "", [again], along);
  return again;
}

/** Sends the answers, and gives `tell` what came of each form. */
export function useSharedAnswers(tell: (forms: readonly FormCame[]) => void): SharedAnswers {
  const busy = useRef(false);
  const [sending, setSending] = useState<Sending>();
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
    setSending({ ...standing, done: 0 });
    const rows = new Map(standing.waiting.map((row) => [row.id, row]));
    const came = await answeredAll(window.applycalm, to, given, (done) =>
      setSending({ ...standing, done }),
    );
    const forms = came.flatMap((one): FormCame[] => {
      const row = rows.get(one.ask.application);
      return row === undefined ? [] : [{ ...one, row, given }];
    });
    keepsLeft(same, forms);
    setSending(undefined);
    setRound((now) => now + 1);
    ended(forms, forms);
  };
  const retry = async (...[form, all]: Parameters<SharedAnswers["retry"]>) => {
    const { ask } = form;
    if (busy.current || notAgain(ask) !== undefined) return;
    busy.current = true;
    setRetrying(askKey(ask));
    const again = await sentAgain(window.applycalm, form);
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
