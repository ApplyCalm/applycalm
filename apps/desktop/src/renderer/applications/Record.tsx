import type { TFunction } from "i18next";
import { FileText } from "lucide-react";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { dayMonth } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import type { Kept, RecordEvent, Status } from "../preview/model.ts";
import { ContentText, Dot, Icon } from "@applycalm/ui";
import { StatusMenu } from "../workspace/AgentHeader.tsx";
import { cvVersion, Facts } from "../workspace/Facts.tsx";
import { statusWord } from "../workspace/words.ts";
import { closedBeforeApplying } from "./closed-posting.ts";
import { PostingMark } from "./PostingMark.tsx";

function eventWord(t: TFunction, event: RecordEvent): string {
  if (event.kind === "saved") return t("record.saved");
  if (event.kind === "applied") return t("record.applied");
  return t("record.moved", { status: statusWord(t, event.to) });
}

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="text-heading font-medium">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Sent({ kept }: { readonly kept: Kept }) {
  const { t } = useTranslation();
  const language = useLanguage();
  if (kept.cv === undefined) return null;
  return (
    <Section title={t("record.cvSent")}>
      <p className="flex flex-wrap items-center gap-x-2 text-body">
        <Icon icon={FileText} className="text-ink-muted" />
        <bdi dir="ltr">{kept.cv.file}</bdi>
        <Dot />
        <span data-cv-version="" className="text-ink-muted">
          {cvVersion(t, kept.cv, language)}
        </span>
      </p>
    </Section>
  );
}

function Answers({ kept }: { readonly kept: Kept }) {
  const { t } = useTranslation();
  if (kept.answers.length === 0) return null;
  return (
    <Section title={t("record.answers")}>
      <dl className="flex flex-col gap-3">
        {kept.answers.map(({ question, answer }) => (
          <div key={question} className="flex flex-col gap-1">
            <dt>
              <ContentText className="text-small text-ink-muted">{question}</ContentText>
            </dt>
            <dd>
              <ContentText className="text-body">{answer}</ContentText>
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

/** The job description as it was saved, in its own language. */
function Job({ kept }: { readonly kept: Kept }) {
  const { t } = useTranslation();
  if (kept.job === undefined) return null;
  return (
    <Section title={t("record.job")}>
      <div lang={kept.job.language} className="flex flex-col gap-2">
        {kept.job.text.map((paragraph) => (
          <ContentText key={paragraph} className="text-body">
            {paragraph}
          </ContentText>
        ))}
      </div>
    </Section>
  );
}

/** What happened, by day: the record's events, and the day its posting closed. */
function Activity({ kept }: { readonly kept: Kept }) {
  const { t } = useTranslation();
  const language = useLanguage();
  const closed =
    kept.postingClosed === undefined
      ? []
      : [{ at: kept.postingClosed, words: t("record.postingClosed") }];
  const lines = [
    ...kept.events.map((event) => ({ at: event.at, words: eventWord(t, event) })),
    ...closed,
  ].toSorted((a, b) => a.at.getTime() - b.at.getTime());
  return (
    <Section title={t("record.activity")}>
      <ol className="flex flex-col gap-1 text-small">
        {lines.map((line) => (
          <li key={line.at.getTime()} className="flex gap-3">
            <span className="w-16 shrink-0 text-ink-muted tabular-nums">
              {dayMonth(line.at, language)}
            </span>
            <span>{line.words}</span>
          </li>
        ))}
      </ol>
    </Section>
  );
}

/**
 * The record of an application that is not in progress, beside the list, as in Linear. It keeps
 * what was sent and offers no action that would change it (DESIGN.md, An open application).
 */
export function ApplicationRecord({
  kept,
  onMove,
}: {
  readonly kept: Kept;
  /** Moves the application to the status the person chose in "Move to". */
  readonly onMove?: ((status: Status) => void) | undefined;
}) {
  const id = useId();
  return (
    <section
      data-part="record"
      aria-labelledby={id}
      className="min-h-0 min-w-0 flex-1 overflow-y-auto"
    >
      <header className="flex flex-col gap-3 border-b border-line px-6 pt-4 pb-4">
        <div className="min-w-0">
          <h2 id={id} className="text-title leading-snug font-medium">
            <bdi>{kept.role}</bdi>
          </h2>
          <p className="flex flex-wrap items-center gap-x-2 text-small text-ink-muted">
            <bdi>{kept.company}</bdi>
            {kept.site === undefined ? null : (
              <>
                <Dot />
                <bdi dir="ltr">{kept.site}</bdi>
              </>
            )}
          </p>
        </div>
        {/* At the start of its own row, as in the Workspace, so it sits in the same place in both languages. */}
        <div className="flex items-center gap-3">
          <StatusMenu status={kept.status} onMove={onMove} />
          {closedBeforeApplying(kept) ? <PostingMark /> : null}
        </div>
        <Facts application={kept} />
      </header>
      <div className="flex max-w-2xl flex-col gap-6 px-6 py-6">
        <Sent kept={kept} />
        <Answers kept={kept} />
        <Job kept={kept} />
        <Activity kept={kept} />
      </div>
    </section>
  );
}
