import { UNKNOWN_LANGUAGE } from "@applycalm/core/languages";
import { Button, CheckboxField, ContentText, FOCUS, Icon, TextField } from "@applycalm/ui";
import { Bookmark, ChevronDown, ChevronUp, MessageCircleQuestion, Send } from "lucide-react";
import { useContext, useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { clock } from "../format.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import type { FeedItem } from "../preview/model.ts";
import { nameOfLanguage } from "../language-names.ts";
import { ANSWER_MAX } from "../../shared/job.ts";
import { useAnswerDraft } from "./answer-draft.ts";
import { useCardActions } from "./card-actions.ts";
import { CARD, HEADING } from "./Cards.tsx";
import { pressOnce } from "./choice-press.ts";
import { offReasonOf } from "./composer-send.ts";
import { AttachButton, DraftFilesNote } from "./ComposerPictures.tsx";
import { DraftFiles } from "./DraftFiles.tsx";
import { KeepPlace } from "./feed-follow.ts";
import { FIND_FOLD, FIND_OPENS } from "./find-marks.ts";
import { useDraftKey } from "./kept.ts";
import { isLockedFile } from "./locked-pdf.ts";
import { pastRoom } from "./picture-draft.ts";
import { QuestionOptions } from "./QuestionOptions.tsx";
import { SentFiles } from "./SentFiles.tsx";
import { useAnswerSend } from "./use-answer-send.ts";
import { useDraftFiles } from "./use-draft-files.ts";
import { useOffReason } from "./use-off-reason.ts";
import type { PictureDraft } from "./use-picture-draft.ts";

interface QuestionProps {
  readonly item: Omit<Extract<FeedItem, { kind: "question" }>, "kind" | "at">;
}

interface AnswerProps extends QuestionProps {
  /** The id of the question's words. */
  readonly prompt: string;
}

export function focusAnswer() {
  const form = document.querySelector('[data-part="answer"]');
  const fold = form?.closest("article")?.querySelector(`[${FIND_FOLD}]`);
  // The field must be visible before the browser will focus it.
  if (fold) flushSync(() => fold.dispatchEvent(new Event(FIND_OPENS)));
  // A question of the person's own setup has inputs alone. Here one is the box that saves.
  const field =
    form?.querySelector<HTMLElement>("textarea, [data-choice]") ??
    form?.querySelector<HTMLElement>("input");
  field?.focus();
}

function Answered({ item }: QuestionProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (item.blank)
    return (
      <p className="mt-2 flex flex-wrap items-center gap-x-3 text-small text-ink-muted">
        {t("question.leftBlank")}
        {item.sentAt === undefined ? null : (
          <time dateTime={item.sentAt.toISOString()}>{clock(item.sentAt, locale)}</time>
        )}
      </p>
    );
  return (
    <>
      <div className="mt-3 border-s-2 border-line-strong ps-3">
        <ContentText className="text-body">{item.draft}</ContentText>
        {item.files === undefined ? null : (
          <div data-part="answer-files" className="mt-2 flex flex-col items-start gap-2">
            <SentFiles {...item.files} inCard />
          </div>
        )}
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-x-3 text-small text-ink-muted">
        {item.sentAt === undefined
          ? null
          : t("question.sentAt", { time: clock(item.sentAt, locale) })}
        {item.saved ? (
          <span className="flex items-center gap-1">
            <Icon icon={Bookmark} />
            {t("question.saved")}
          </span>
        ) : null}
      </p>
    </>
  );
}

/** The saved answer the draft came from, so the person can compare the two before they send. */
export function Original({ text, language: code }: NonNullable<QuestionProps["item"]["original"]>) {
  const { t } = useTranslation();
  const language = useLanguage();
  const known = code !== UNKNOWN_LANGUAGE;
  return (
    <div data-part="original" className="mt-3">
      <h3 className="text-small font-medium text-ink-muted">
        {known
          ? t("question.original", { language: nameOfLanguage(code, language) })
          : t("question.originalUnknown")}
      </h3>
      <div className="mt-1 border-s-2 border-line-strong ps-3">
        <ContentText lang={code} className="text-body wrap-anywhere">
          {text}
        </ContentText>
      </div>
      <p className="mt-2 text-small text-ink-muted">
        {known ? t("question.translated") : t("question.maybeTranslated")}
      </p>
    </div>
  );
}

interface SaveProps {
  readonly save: boolean;
  readonly tick: (save: boolean) => void;
  readonly disabled?: boolean;
}

/** Whether to keep the answer, on the computer that the question is from. */
function SaveBox({ save, tick, disabled = false }: SaveProps) {
  const { t } = useTranslation();
  const there = useCardActions()?.there;
  const words =
    there === undefined ? t("question.save") : t("other.saveThere", { computer: there.computer });
  return (
    <CheckboxField label={words} defaultChecked={save} disabled={disabled} onCheckedChange={tick} />
  );
}

/** The files of the answer to question `number`, apart from those of the message box. */
function useAnswerFiles(number: number | undefined) {
  const actions = useCardActions();
  const key = `${useDraftKey()}/question/${String(number)}`;
  return useDraftFiles(
    { attach: actions?.attach, onPreview: actions?.openPreview, max: ANSWER_MAX },
    key,
  );
}

type DraftFilesOf = ReturnType<typeof useDraftFiles>;

/** The files that go with the answer, and the line that says where they go. */
function AnswerFiles({ files }: { readonly files: DraftFilesOf }) {
  const { t } = useTranslation();
  const note = useId();
  if (!files.takes) return null;
  return (
    <div data-part="answer-draft-files" className="flex flex-col gap-2">
      <DraftFiles files={files} warning={files.warning} />
      {files.attached ? (
        <p className="text-small text-ink-muted">{t("composer.toProviderWithPictures")}</p>
      ) : null}
      <DraftFilesNote id={note} attached={files.attached} />
    </div>
  );
}

/** Why the answer cannot go now, for the hover text of its button. */
function whyOff({ reading, interrupted, pictures }: PictureDraft, text: string, busy: boolean) {
  return offReasonOf(
    {
      off: undefined,
      busy,
      reading,
      interrupted: interrupted.length > 0,
      locked: pictures.some(isLockedFile),
      pastRoom: pastRoom(pictures),
      pictured: pictures.length > 0,
      max: ANSWER_MAX,
    },
    text,
  );
}

interface AnswerButtonsProps {
  readonly files: DraftFilesOf;
  readonly text: string;
  readonly off: boolean;
  readonly sending: boolean;
  readonly leaveBlank: (() => void) | undefined;
  readonly pending: "answer" | "blank" | undefined;
}

function AnswerButtons({ files, text, off, sending, leaveBlank, pending }: AnswerButtonsProps) {
  const { t } = useTranslation();
  const why = useOffReason(whyOff(files.draft, text, sending), ANSWER_MAX);
  const unsent = useCardActions()?.there?.off === true;
  return (
    <div className="ms-auto flex flex-wrap items-center justify-end gap-2">
      {leaveBlank === undefined ? null : (
        <Button
          type="button"
          aria-busy={pending === "blank"}
          title={files.draft.reading ? t("composer.off.reading") : undefined}
          disabled={sending || unsent || files.draft.reading}
          onClick={leaveBlank}
        >
          {pending === "blank" ? t("question.leavingBlank") : t("question.leaveBlank")}
        </Button>
      )}
      {files.takes ? <AttachButton {...files.chooser} /> : null}
      <Button
        type="submit"
        kind="main"
        icon={Send}
        pointing
        title={pending === "blank" ? undefined : why}
        disabled={off || why !== undefined || text.trim() === ""}
      >
        {pending === "answer" ? t("question.sending") : t("question.send")}
      </Button>
    </div>
  );
}

/**
 * The person's answer, the agent's draft at first, and whether to save it for later applications,
 * which a question about this job only does not offer. The header's Go to question finds it. Both
 * stay as the person left them when they open another application and come back. Where the form
 * offers options, a press on one sends it, and the field takes any other answer. The files the
 * person attached go with either, as T3 Code's question panel sends them. The whole form is off
 * while the answer is on its way.
 */
function AnswerForm({ item, prompt }: AnswerProps) {
  const { t } = useTranslation();
  const { number, options = [] } = item;
  const { text, save, write, tick, sent } = useAnswerDraft(number, item.draft);
  const files = useAnswerFiles(number);
  const { draft, draftKey } = files;
  const submit = useAnswerSend({ number, save, draft, draftKey, sent });
  const { send, sending, off, pending } = submit;
  const leaveBlank = item.optionalDemographic ? submit.leaveBlank : undefined;
  const unsaid = draft.pictures.length > 0 && text.trim() === "";
  return (
    <div
      {...(sending ? {} : files.drop)}
      data-over={files.over && !sending ? "" : undefined}
      className="mt-3 outline-offset-4 outline-link data-over:rounded-control data-over:outline-2"
    >
      <form
        data-part="answer"
        data-draft={draftKey}
        onSubmit={(event) => {
          event.preventDefault();
          send(text);
        }}
      >
        <fieldset disabled={sending} className="flex min-w-0 flex-col gap-3">
          {options.length === 0 ? null : (
            <QuestionOptions
              labelledBy={prompt}
              options={options}
              chosen={text}
              disabled={off}
              onPick={send}
            />
          )}
          <TextField
            label={options.length === 0 ? t("question.answer") : t("question.other")}
            defaultValue={options.includes(text) ? "" : text}
            multiline
            rows={options.length === 0 ? 5 : 2}
            onChange={write}
            area={{ onPaste: files.onPaste, onKeyDown: files.onKeyDown }}
            {...(unsaid ? { description: t("composer.placeholderPictures") } : {})}
          />
          <AnswerFiles files={files} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            {item.saveable === false ? null : (
              <SaveBox save={save} tick={tick} disabled={sending} />
            )}
            <AnswerButtons {...{ files, text, off, sending, pending, leaveBlank }} />
          </div>
        </fieldset>
      </form>
    </div>
  );
}

/**
 * A held question's answer, Yes or No alone, which sends at once as a single choice in T3 Code's
 * question panel does. No words of an answer could give the field it holds (Question 79). Save
 * stays as the person left it when they open another application and come back.
 */
function ChoiceForm({ item }: QuestionProps) {
  const { t } = useTranslation();
  const actions = useCardActions();
  const { number } = item;
  const { save, tick, sent: answered } = useAnswerDraft(number, "");
  const [sent, setSent] = useState(false);
  const off = sent || actions?.there?.off === true;
  const pressed = useRef(false);
  const send = (choice: "yes" | "no") => {
    if (actions === undefined || number === undefined) return;
    void pressOnce(pressed, setSent, async () => {
      if ((await actions.answerChoice(number, choice, save)) === "notTaken") return "refused";
      answered();
      return "kept";
    });
  };
  return (
    <div data-part="answer" className="mt-3 flex flex-wrap items-center justify-between gap-3">
      {item.saveable === false ? null : <SaveBox save={save} tick={tick} />}
      <div className="flex gap-2">
        <Button data-choice disabled={off} onClick={() => send("yes")}>
          {t("question.yes")}
        </Button>
        <Button disabled={off} onClick={() => send("no")}>
          {t("question.no")}
        </Button>
      </div>
    </div>
  );
}

function PendingQuestion({ item }: QuestionProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(true);
  const body = useId();
  const title = useId();
  const prompt = useId();
  const words = useRef<HTMLParagraphElement>(null);
  const keepPlace = useContext(KeepPlace);
  useEffect(() => {
    const line = words.current;
    if (!line) return undefined;
    const expand = () => {
      // Following the end would pull the first answer out of view when more cards follow.
      keepPlace("message");
      setOpen(true);
    };
    line.addEventListener(FIND_OPENS, expand);
    return () => line.removeEventListener(FIND_OPENS, expand);
  }, [keepPlace]);
  return (
    <>
      <h2 className={`relative flex items-center gap-2 pe-6 ${HEADING}`} aria-labelledby={title}>
        <Icon icon={MessageCircleQuestion} className="text-attention" />
        <span id={title}>{t("question.title")}</span>
        <button
          type="button"
          aria-labelledby={`${title} ${prompt}`}
          aria-expanded={open}
          aria-controls={body}
          title={open ? t("question.fold") : t("question.expand")}
          className={`absolute inset-0 flex items-center justify-end rounded-control text-ink-muted hover:text-ink ${FOCUS}`}
          onClick={(event) => {
            keepPlace("message");
            flushSync(() => setOpen(!open));
            if (!open) event.currentTarget.closest("article")?.scrollIntoView({ block: "nearest" });
          }}
        >
          <Icon icon={open ? ChevronUp : ChevronDown} />
        </button>
      </h2>
      <ContentText
        id={prompt}
        ref={words}
        {...(open ? {} : { [FIND_FOLD]: "question" })}
        className={`text-body wrap-anywhere ${open ? "mt-2" : "mt-1 line-clamp-1 text-ink-muted"}`}
      >
        {item.question}
      </ContentText>
      <div id={body} hidden={!open}>
        {item.original === undefined ? null : <Original {...item.original} />}
        {item.yesNo === true ? (
          <ChoiceForm item={item} />
        ) : (
          <AnswerForm item={item} prompt={prompt} />
        )}
      </div>
    </>
  );
}

export function QuestionCard({ item }: QuestionProps) {
  const { t } = useTranslation();
  const closed = item.closed === true;
  return (
    <article className={CARD}>
      {item.sentAt === undefined && !closed ? (
        <PendingQuestion item={item} />
      ) : (
        <>
          <h2 className={HEADING}>{t("question.title")}</h2>
          <ContentText className="mt-2 text-body wrap-anywhere">{item.question}</ContentText>
          {closed ? (
            <p className="mt-2 text-small text-ink-muted">{t("question.closed")}</p>
          ) : (
            <Answered item={item} />
          )}
        </>
      )}
    </article>
  );
}
