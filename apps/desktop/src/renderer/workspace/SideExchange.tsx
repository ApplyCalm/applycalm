// A question of the side chat with how it stands or what it was answered, which the person can bring
// to the message box as a quote.
import { Button, ContentText, Icon } from "@applycalm/ui";
import { CircleAlert, CircleStop, LoaderCircle, type LucideIcon, Quote } from "lucide-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import type { SideQuestion } from "../../shared/side-chat.ts";
import { AgentName } from "./AgentName.tsx";
import { CopyMessage } from "./CopyMessage.tsx";
import { wordsOf } from "./live-agent.ts";
import { selectedIn, useQuote } from "./QuoteMessage.tsx";
import { useSideWords } from "./side-words.ts";

const OWN = "text-body wrap-anywhere whitespace-pre-wrap [unicode-bidi:plaintext]";

function Asked({ text }: { readonly text: string }) {
  const { t } = useTranslation();
  return (
    <div className="flex justify-end ps-12">
      <div className="group/message relative max-w-full">
        <div data-from="person" className="rounded-card bg-sunken px-3 py-2">
          <span className="sr-only">{t("side.yourQuestion")}</span>
          <ContentText className={OWN}>{text}</ContentText>
        </div>
        <CopyMessage text={text} className="absolute end-full bottom-2 pe-1" />
      </div>
    </div>
  );
}

interface ExchangeProps {
  readonly application: string;
  readonly question: SideQuestion;
}

function Answer({ application, text }: { readonly application: string; readonly text: string }) {
  const { t } = useTranslation();
  const words = useRef<HTMLParagraphElement>(null);
  const { quote, off } = useQuote(application);
  const press = () => quote((words.current && selectedIn(words.current)) || text);
  return (
    <div className="group/message relative flex flex-col items-start gap-1">
      <ContentText
        ref={words}
        className="w-full text-body leading-relaxed wrap-anywhere whitespace-pre-wrap [unicode-bidi:plaintext]"
      >
        {text}
      </ContentText>
      <div className="-ms-2 flex items-center gap-1">
        <Button
          size="small"
          kind="plain"
          icon={Quote}
          disabled={off}
          title={t("side.quoteHelp")}
          className="text-ink-muted disabled:text-line-strong"
          // A press would otherwise drop the selection it quotes.
          onMouseDown={(event) => event.preventDefault()}
          onClick={press}
        >
          {t("side.quote")}
        </Button>
        <span className="relative size-5">
          <CopyMessage text={text} className="absolute inset-0" />
        </span>
      </div>
    </div>
  );
}

const MARKS: Record<Exclude<SideQuestion["state"], "answered">, [LucideIcon, string]> = {
  working: [LoaderCircle, "animate-spin text-accent motion-reduce:animate-none"],
  failed: [CircleAlert, "text-danger"],
  stopped: [CircleStop, "text-ink-muted"],
  appClosed: [CircleStop, "text-ink-muted"],
};

/** Who was asked, and unless there is an answer how the question stands. */
function Standing({ question }: Pick<ExchangeProps, "question">) {
  const words = useSideWords(question);
  const { state } = question;
  const [icon, tone] = state === "answered" ? [undefined, ""] : MARKS[state];
  return (
    <div
      data-part="side-standing"
      className="flex min-w-0 flex-col gap-1 text-small text-ink-muted"
    >
      {icon === undefined ? null : (
        // The icon stands after the words, so one that turns leaves the line's start where it is.
        <div className="flex gap-2">
          <p className="min-w-0 text-ink">{words}</p>
          <Icon icon={icon} className={`mt-0.5 shrink-0 ${tone}`} />
        </div>
      )}
      <AgentName wrap agent={wordsOf(question.agent)} />
    </div>
  );
}

export function SideExchange({ application, question }: ExchangeProps) {
  const { answer } = question;
  return (
    <li data-part="side-question" className="flex flex-col gap-3">
      <Asked text={question.question} />
      <Standing question={question} />
      {answer === null ? null : <Answer {...{ application }} text={answer} />}
    </li>
  );
}
