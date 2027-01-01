// Feed cards for Journey C routes: prepared pack (C1, job board only) and email draft (C2, email).
import { Button, ContentText, Icon, PAGE_ICON } from "@applycalm/ui";
import { Check, Copy, FileText, FolderOpen, Mail } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import type { FeedItem } from "../preview/model.ts";
import { CARD, HEADING } from "./Cards.tsx";
import { useRunActions } from "./run-actions.ts";

type PackItem = Extract<FeedItem, { kind: "pack" }>;
type EmailItem = Extract<FeedItem, { kind: "emailDraft" }>;

function DraftedAnswerRow({
  question,
  answer,
  earlier,
}: PackItem["answers"][number] & Pick<PackItem, "earlier">) {
  const { t } = useTranslation();
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try {
      await window.applycalm.copyText(answer);
      setState("copied");
    } catch {
      setState("failed");
    }
  };
  return (
    <li className="border-t border-line pt-3 first:border-t-0 first:pt-0">
      <div className="flex items-start justify-between gap-2">
        <ContentText className="pt-1.5 text-small font-medium">{question}</ContentText>
        {earlier ? null : (
          <Button size="small" icon={state === "copied" ? Check : Copy} onClick={() => void copy()}>
            {state === "copied" ? t("pack.copied") : t("pack.copy")}
          </Button>
        )}
      </div>
      <ContentText className="mt-1 whitespace-pre-wrap text-small text-ink-muted">
        {answer}
      </ContentText>
      {state === "failed" ? (
        <p role="alert" className="mt-1 text-small text-danger">
          {t("pack.copyFailed")}
        </p>
      ) : null}
    </li>
  );
}

/** Shows the CV's file, and gives whether that worked. */
async function showsCv(actions: ReturnType<typeof useRunActions>): Promise<boolean> {
  if (actions?.showCvFile === undefined) return false;
  try {
    await actions.showCvFile();
    return true;
  } catch {
    return false;
  }
}

function ShowPackCv() {
  const { t } = useTranslation();
  const actions = useRunActions();
  const [failed, setFailed] = useState(false);
  const reveal = async () => {
    setFailed(false);
    // One that worked says nothing of a later press that failed.
    if (!(await showsCv(actions))) setFailed(true);
  };
  return (
    <>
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
    </>
  );
}

/**
 * Prepared pack card for a job-board-only application (PRD, Journey C1). One made for a CV the
 * application has no more says so and has no buttons, as they would act on the CV of now.
 */
export function PackCard({ item }: { readonly item: PackItem }) {
  const { t } = useTranslation();
  return (
    <article className={CARD} data-part="pack-card">
      <h2 className={HEADING}>{t("pack.heading")}</h2>
      {item.note.length > 0 ? (
        <ContentText className="mt-2 text-small text-ink-muted">{item.note}</ContentText>
      ) : null}
      <p className="mt-3 flex items-center gap-2 text-small">
        <Icon icon={FileText} className={PAGE_ICON.pink} />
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
                {...(item.earlier ? { earlier: item.earlier } : {})}
              />
            ))}
          </ul>
        </div>
      ) : null}
      {item.earlier ? (
        <p className="mt-3 text-small text-ink-muted">{t("pack.earlier")}</p>
      ) : (
        <ShowPackCv />
      )}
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
        <Icon icon={FileText} className={PAGE_ICON.pink} />
        <span>{t("emailDraft.attachNote")}</span>
        <bdi className="min-w-0 truncate text-ink-muted">{item.file}</bdi>
      </p>
    </>
  );
}

/** A draft for a CV the application has no more, which opens no email and says why. */
function EarlierEmailDraft({ item }: { readonly item: EmailItem }) {
  const { t } = useTranslation();
  const why = useId();
  return (
    <article className={CARD} data-part="email-draft-card">
      <h2 className={HEADING}>{t("emailDraft.heading")}</h2>
      <EmailDraftBody item={item} />
      <p id={why} className="mt-3 text-small text-ink-muted">
        {t("emailDraft.earlier")}
      </p>
      <div className="mt-4 flex">
        <Button kind="main" icon={Mail} disabled aria-describedby={why}>
          {t("emailDraft.openMail")}
        </Button>
      </div>
    </article>
  );
}

/** Drafted email card for an email-only application (PRD, Journey C2). */
export const EmailDraftCard = ({ item }: { readonly item: EmailItem }) =>
  item.earlier ? <EarlierEmailDraft item={item} /> : <CurrentEmailDraft item={item} />;

function CurrentEmailDraft({ item }: { readonly item: EmailItem }) {
  const { t } = useTranslation();
  const actions = useRunActions();
  const [notice, setNotice] = useState<"copied" | "allCopied" | "mailFailed" | "cvFailed">();
  const openMail = async () => {
    setNotice(undefined);
    if (actions?.openEmailDraft === undefined) {
      setNotice("mailFailed");
      return;
    }
    try {
      const result = await actions.openEmailDraft();
      if (result.bodyCopied) setNotice(result.subjectCopied ? "allCopied" : "copied");
    } catch {
      setNotice("mailFailed");
    }
  };
  const reveal = async () => {
    setNotice(undefined);
    if (!(await showsCv(actions))) setNotice("cvFailed");
  };
  return (
    <article className={CARD} data-part="email-draft-card">
      <h2 className={HEADING}>{t("emailDraft.heading")}</h2>
      <EmailDraftBody item={item} />
      {notice === "copied" || notice === "allCopied" ? (
        <p role="status" className="mt-3 text-small text-ink-muted">
          {notice === "copied" ? t("emailDraft.bodyCopied") : t("emailDraft.allCopied")}
        </p>
      ) : null}
      {notice === "mailFailed" || notice === "cvFailed" ? (
        <p role="alert" className="mt-3 text-small text-danger">
          {notice === "mailFailed" ? t("emailDraft.openFailed") : t("pack.showCvFailed")}
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button kind="main" icon={Mail} onClick={() => void openMail()}>
          {t("emailDraft.openMail")}
        </Button>
        <Button icon={FolderOpen} onClick={() => void reveal()}>
          {t("record.showCvFile")}
        </Button>
      </div>
    </article>
  );
}
