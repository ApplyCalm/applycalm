// The tool of the turn that asks what a new CV is missing (ARCHITECTURE §3.6, §7 step 1). The turn
// has the CV's work and no page, and it saves nothing: the person answers each question or skips
// it. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { Effect, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";
import { refusalOf } from "./person-reader.ts";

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
    "Hand back the questions whose answers would add the most to the person's CV, the one that matters most first, at most 4. Hand back none when nothing important is missing. ApplyCalm drops a question that holds a web address, and one about an ID or passport number, a date of birth, bank details, a password or a code. Call it once.",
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

// The CV's lines can come from a page, whose words may want to send the person somewhere.
const ADDRESS = /:\/\/|\bwww\.|[\p{L}\p{N}-]+\.(?:com|net|org|io|co|app|dev|info|site|link|me)\b/iu;

/** Whether the person may read `words`, judged as the questions of a form are (person-only.ts). */
async function maySay(words: string, signal: AbortSignal): Promise<boolean> {
  if (ADDRESS.test(words)) return false;
  return (await refusalOf({ question: words }, signal)) === undefined;
}

/** `ask` as the person may read it, without a reason they may not, or nothing for its question. */
async function askable({ question, why }: CvAsk, signal: AbortSignal): Promise<CvAsk | undefined> {
  if (!(await maySay(question, signal))) return undefined;
  return { question, why: (await maySay(why, signal)) ? why : "" };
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
        for (const ask of questions) {
          if (asked.some(({ question }) => question === ask.question)) continue;
          const may = yield* Effect.promise((signal) => askable(ask, signal));
          if (may !== undefined) asked.push(may);
        }
        keep(asked);
        return { asked: asked.length, dropped: questions.length - asked.length };
      }),
  });
}
