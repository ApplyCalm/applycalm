// Feed cards for Journey C routes: prepared pack (C1, job board only) and email draft (C2, email).
// Rendered strictly from design tokens and shared @applycalm/ui components (AGENTS.md, rule 25).
import { Button, ContentText, Icon } from "@applycalm/ui";
import { Check, Copy, FileText, FolderOpen, Mail } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { FeedItem } from "../preview/model.ts";
import { CARD, HEADING } from "./Cards.tsx";
import { useRunActions } from "./run-actions.ts";

type PackItem = Extract<FeedItem, { kind: "pack" }>;
type EmailItem = Extract<FeedItem, { kind: "emailDraft" }>;

function DraftedAnswerRow({
  question,
  answer,
}: {
  readonly question: string;
  readonly answer: string;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(answer);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <li className="border-t border-line pt-3 first:border-t-0 first:pt-0">
      <div className="flex items-start justify-between gap-2">
        <ContentText className="text-small font-medium">{question}</ContentText>
        <Button icon={copied ? Check : Copy} onClick={() => void copy()}>
          {copied ? t("pack.copied") : t("pack.copy")}
        </Button>
      </div>
      <ContentText className="mt-1 whitespace-pre-wrap text-small text-ink-muted">
        {answer}
      </ContentText>
    </li>
  );
}

/** Prepared pack card for a job-board-only application (PRD, Journey C1). */
export function PackCard({ item }: { readonly item: PackItem }) {
  const { t } = useTranslation();
  const actions = useRunActions();
  const [failed, setFailed] = useState(false);
  const reveal = async () => {
    setFailed(false);
    try {
      await actions?.showCvFile?.();
    } catch {
      setFailed(true);
    }
  };
  return (
    <article className={CARD} data-part="pack-card">
      <h2 className={HEADING}>{t("pack.heading")}</h2>
      {item.note.length > 0 ? (
        <ContentText className="mt-2 text-small text-ink-muted">{item.note}</ContentText>
      ) : null}
      <p className="mt-3 flex items-center gap-2 text-small">
        <Icon icon={FileText} className="text-ink-muted" />
        <span>{t("pack.cvLabel")}</span>
        <bdi className="min-w-0 truncate text-ink-muted">{item.file}</bdi>
      </p>
      {item.answers.length > 0 ? (
        <div className="mt-4 border-t border-line pt-3">
          <h3 className="text-small font-medium text-ink-muted">{t("pack.answersHeading")}</h3>
          <ul className="mt-2 flex flex-col gap-3">
            {item.answers.map((entry, index) => (
              <DraftedAnswerRow
                key={`${entry.question}-${index}`}
                question={entry.question}
                answer={entry.answer}
              />
            ))}
          </ul>
        </div>
      ) : null}
      {failed ? (
        <p role="alert" className="mt-3 text-small text-danger">
          {t("pack.showCvFailed")}
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button kind="main" icon={FolderOpen} onClick={() => void reveal()}>
          {t("record.showCvFile")}
        </Button>
      </div>
    </article>
  );
}

function EmailDraftBody({ item }: { readonly item: EmailItem }) {
  const { t } = useTranslation();
  return (
    <>
      <dl className="mt-3 flex flex-col gap-2 text-small">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <dt className="text-ink-muted">{t("emailDraft.to")}</dt>
          <dd>
            <bdi dir="ltr">{item.to}</bdi>
          </dd>
        </div>
        <div className="flex flex-wrap items-baseline gap-x-2">
          <dt className="text-ink-muted">{t("emailDraft.subject")}</dt>
          <dd>
            <ContentText>{item.subject}</ContentText>
          </dd>
        </div>
      </dl>
      <ContentText className="mt-3 whitespace-pre-wrap rounded-control bg-sunken px-3 py-2 text-small">
        {item.body}
      </ContentText>
      <p className="mt-3 flex items-center gap-2 text-small">
        <Icon icon={FileText} className="text-ink-muted" />
        <span>{t("emailDraft.attachNote")}</span>
        <bdi className="min-w-0 truncate text-ink-muted">{item.file}</bdi>
      </p>
    </>
  );
}

/** Drafted email card for an email-only application (PRD, Journey C2). */
export function EmailDraftCard({ item }: { readonly item: EmailItem }) {
  const { t } = useTranslation();
  const actions = useRunActions();
  const [error, setError] = useState<"mail" | "cv" | undefined>();
  const runAction = async (kind: "mail" | "cv", fn: (() => Promise<void>) | undefined) => {
    setError(undefined);
    try {
      await fn?.();
    } catch {
      setError(kind);
    }
  };
  return (
    <article className={CARD} data-part="email-draft-card">
      <h2 className={HEADING}>{t("emailDraft.heading")}</h2>
      <EmailDraftBody item={item} />
      {error !== undefined ? (
        <p role="alert" className="mt-3 text-small text-danger">
          {error === "mail" ? t("emailDraft.openFailed") : t("pack.showCvFailed")}
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          kind="main"
          icon={Mail}
          onClick={() => void runAction("mail", actions?.openEmailDraft)}
        >
          {t("emailDraft.openMail")}
        </Button>
        <Button icon={FolderOpen} onClick={() => void runAction("cv", actions?.showCvFile)}>
          {t("record.showCvFile")}
        </Button>
      </div>
    </article>
  );
}
