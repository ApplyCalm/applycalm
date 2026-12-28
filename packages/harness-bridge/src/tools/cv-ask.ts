// The tool of the turn that asks what a new CV is missing (ARCHITECTURE §3.6, §7 step 1). The turn
// has the CV's work and no page, and it saves nothing: the person answers each question or skips
// it. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { Effect, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";
import { askRead } from "./person-reader.ts";

const ToolFailure = Schema.Struct({ message: Schema.String });

/** The most questions one CV is asked, as each one takes the person's time. */
export const CV_ASKS_MAX = 4;

const named = (max: number) => Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(max));

export const CvAsk = Schema.Struct({
  question: named(300).annotate({
    description: "One question, to the person as “you”, that they can answer from memory.",
  }),
  why: named(200).annotate({
    description: "One short, plain line on what the answer adds to the CV.",
  }),
});
export type CvAsk = typeof CvAsk.Type;

const CvAskTool = Tool.make("ac_cv_ask", {
  description:
    "Hand back the questions whose answers would add the most to the person's CV, the one that matters most first, at most 4. Hand back none when nothing important is missing. ApplyCalm drops a question that holds a link or an email address, and one about an ID or passport, a date of birth, bank details, a password or a code, also when it only asks whether the person has one. Call it once.",
  parameters: Schema.Struct({
    questions: Schema.Array(CvAsk).check(Schema.isMaxLength(CV_ASKS_MAX)),
  }),
  success: Schema.Struct({ asked: Schema.Int, dropped: Schema.Int }),
  failure: ToolFailure,
  failureMode: "return",
})
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false);

export const CvAskToolkit = Toolkit.make(CvAskTool);

/** One turn that asks, and where the questions the person may be asked go. */
export interface CvAskRun {
  readonly keep: (questions: readonly CvAsk[]) => void;
}

// The CV's lines can come from a page, whose words may want to send the person somewhere. A bare
// name such as ASP.NET or Booking.com leads nowhere, as the app shows a question as plain text.
const LINKS = [
  /\b[a-z][a-z\d+.-]*:\/\//iu,
  /\b(?:www\.|mailto:)/iu,
  /[^\s@]+@[^\s@]+\.[^\s@]+/u,
  /(?<!\d)\d{1,3}(?:\.\d{1,3}){3}(?!\d)/u,
  // A host with more of an address after it. "Node.js/React" names two tools.
  /[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.(?!js\b)[\p{L}\p{N}-]{2,}(?::\d|\/|[?#][\p{L}\p{N}])/iu,
];
const leadsAway = (words: string): boolean => LINKS.some((link) => link.test(words));

/**
 * Whether the person may be asked `words`, judged as the questions of a form are (person-only.ts).
 * One that takes only Yes or No there, as whether they hold a passport, is no question for a CV.
 */
async function mayAsk(words: string, signal: AbortSignal): Promise<boolean> {
  if (leadsAway(words)) return false;
  const { refusal, yesNo } = await askRead({ question: words }, signal);
  return refusal === undefined && !yesNo;
}

/**
 * `ask` as the person may read it, or nothing for its question. A reason that asks for such a thing,
 * alone or together with the question, goes, and what the person then reads is judged by itself.
 */
async function askable({ question, why }: CvAsk, signal: AbortSignal): Promise<CvAsk | undefined> {
  if (!(await mayAsk(question, signal))) return undefined;
  if (why === "") return { question, why };
  const both = (await mayAsk(why, signal)) && (await mayAsk(`${question} ${why}`, signal));
  return { question, why: both ? why : "" };
}

/** The handler of one turn. A second call after one was taken is refused. */
export function cvAskHandlers({ keep }: CvAskRun) {
  let taken = false;
  return CvAskToolkit.toLayer({
    ac_cv_ask: ({ questions }) =>
      Effect.gen(function* () {
        if (taken) return yield* Effect.fail({ message: "The person has your questions already." });
        taken = true;
        const asked: CvAsk[] = [];
        for (const { question, why } of questions) {
          const ask = { question: question.trim(), why: why.trim() };
          if (ask.question === "" || asked.some((one) => one.question === ask.question)) continue;
          const may = yield* Effect.promise((signal) => askable(ask, signal));
          if (may !== undefined) asked.push(may);
        }
        keep(asked);
        return { asked: asked.length, dropped: questions.length - asked.length };
      }),
  });
}
