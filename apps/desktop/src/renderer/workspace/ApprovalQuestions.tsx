// The questions the agent's own setup asks before it goes on, as T3 Code's question panel draws
// them (ComposerPendingUserInputPanel.tsx). The answers go to the agent, and only the page keeps them
// until then (approval-draft.ts).
import { ASK_ANSWER_MAX, type AskQuestion } from "@applycalm/harness-bridge/asks";
import { Button, ContentText, TextField } from "@applycalm/ui";
import { Send } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import type { WaitingApproval } from "../../shared/approvals.ts";
import { pickedIn, useApprovalDraft } from "./approval-draft.ts";
import { QuestionOptions } from "./QuestionOptions.tsx";
import { useApprovalAnswer } from "./use-approval-answer.ts";

interface AskedProps {
  readonly question: AskQuestion;
  readonly answer: string;
  readonly onAnswer: (answer: string) => void;
}

/** The options of a question that `answer` names, and how a press changes them. */
function usePicked({ question: { options, several, other }, answer, onAnswer }: AskedProps) {
  const labels = options.map(({ label }) => label);
  const [kept, keep] = useState(() => pickedIn(answer, labels, other));
  return {
    chosen: several ? kept : answer,
    pick: (label: string) => {
      const rest = kept.includes(label)
        ? kept.filter((one) => one !== label)
        : labels.filter((one) => one === label || kept.includes(one));
      keep(rest);
      onAnswer(several ? rest.join(", ") : label);
    },
    write: (text: string) => {
      keep([]);
      onAnswer(text);
    },
  };
}

/** One question. A press picks an option, and words in the field take its place. */
function Asked(props: AskedProps) {
  const { question, answer } = props;
  const { t } = useTranslation();
  const prompt = useId();
  // Picking an option empties the field, which holds its own text.
  const [picks, setPicks] = useState(0);
  const { header, options, other } = question;
  const details = new Map(options.map(({ label, description }) => [label, description]));
  const labels = [...details.keys()];
  const { chosen, pick, write } = usePicked(props);
  // What the person wrote before they left the card and came back.
  const [wrote] = useState(() =>
    (chosen === answer ? labels.includes(answer) : chosen.length > 0) ? "" : answer,
  );
  return (
    <div className="mt-3 flex flex-col gap-2">
      {header.trim() === "" ? null : (
        <h3
          dir="auto"
          className="text-small font-medium text-ink-muted [text-align:-webkit-match-parent]"
        >
          {header}
        </h3>
      )}
      <ContentText id={prompt} className="text-body wrap-anywhere">
        {question.question}
      </ContentText>
      {question.several ? (
        <p className="text-small text-ink-muted">{t("question.several")}</p>
      ) : null}
      {labels.length === 0 ? null : (
        <QuestionOptions
          labelledBy={prompt}
          options={labels}
          details={details}
          chosen={chosen}
          disabled={false}
          onPick={(label) => {
            setPicks(picks + 1);
            pick(label);
          }}
        />
      )}
      {labels.length > 0 && !other ? null : (
        <TextField
          key={picks}
          label={labels.length === 0 ? t("question.answer") : t("question.other")}
          detail={question.question}
          defaultValue={picks === 0 ? wrote : ""}
          maxLength={ASK_ANSWER_MAX}
          onChange={write}
        />
      )}
    </div>
  );
}

interface ApprovalQuestionsProps {
  readonly waiting: WaitingApproval;
  readonly questions: readonly AskQuestion[];
}

export function ApprovalQuestions({ waiting, questions }: ApprovalQuestionsProps) {
  const { t } = useTranslation();
  const { off, noYes, answer } = useApprovalAnswer(waiting);
  const { answers, write } = useApprovalDraft(waiting, questions.length, off);
  const missing = answers.some((text) => text.trim() === "");
  return (
    <form
      data-part="answer"
      onSubmit={(event) => {
        event.preventDefault();
        if (!missing) answer({ allowed: true, answers });
      }}
    >
      <fieldset disabled={off} className="min-w-0">
        {questions.map((question, index) => (
          <Asked
            key={index}
            question={question}
            answer={answers[index] ?? ""}
            onAnswer={(text) => write(index, text)}
          />
        ))}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="submit" kind="main" icon={Send} pointing disabled={noYes || missing}>
            {t("question.send")}
          </Button>
          <Button disabled={off} onClick={() => answer({ allowed: false })}>
            {t("approval.noAnswer")}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
