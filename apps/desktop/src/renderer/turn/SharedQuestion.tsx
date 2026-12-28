// One question that several forms ask, with one place for the answer and a tick for each employer it
// goes to. A press on a choice picks it, and the button alone sends, as it says to how many forms.
import { Button, CheckboxField, ContentText, Icon, TextField } from "@applycalm/ui";
import { AppWindow, MessageCircleQuestion, Send } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import type { AskedQuestion } from "../../shared/asked-questions.ts";
import { ANSWER_MAX } from "../../shared/job.ts";
import { count } from "../format.ts";
import type { WaitingJob } from "../frame/waiting-now.ts";
import { useLocale } from "../i18n.ts";
import { CARD, HEADING } from "../workspace/Cards.tsx";
import { offReasonOf } from "../workspace/composer-send.ts";
import { PageLink } from "../workspace/PageLink.tsx";
import { Original } from "../workspace/QuestionCard.tsx";
import { QuestionOptions } from "../workspace/QuestionOptions.tsx";
import { useOffReason } from "../workspace/use-off-reason.ts";
import { useNames } from "./form-names.ts";
import { askKey, type DraftFor, draftsFor, type TogetherStep } from "./question-steps.ts";
import { ownWords, type SharedDraft, sharedDrafts } from "./shared-drafts.ts";

interface SharedQuestionProps {
  readonly step: TogetherStep;
  readonly rows: readonly WaitingJob[];
  /** What the person began, if anything. */
  readonly draft: SharedDraft | undefined;
  /** The forms that asked as the card came up, by askKey. */
  readonly seen: ReadonlySet<string>;
  readonly sending: boolean;
  readonly send: (text: string, save: boolean) => void;
}

const rowOf = (rows: readonly WaitingJob[], ask: AskedQuestion) =>
  rows.find(({ id }) => id === ask.application);

interface DraftsProps extends Pick<SharedQuestionProps, "rows"> {
  readonly drafts: readonly DraftFor[];
  readonly mine: string | undefined;
  readonly onPick: (draft: Pick<DraftFor, "text"> & Partial<DraftFor>) => void;
}

/** The answers there are for each employer, to start from one. None is in the field unseen. */
function Drafts({ drafts, rows, mine, onPick }: DraftsProps) {
  const { t } = useTranslation();
  const names = useNames(rows);
  const heading = useId();
  if (drafts.length === 0 && mine === undefined) return null;
  const all = [
    ...drafts.map((draft) => ({
      draft,
      name: draft.asks.every((ask) => ownWords(ask) !== undefined)
        ? t("turn.together.yoursFor", { name: names(draft.asks) })
        : t("turn.together.draftFor", { name: names(draft.asks) }),
    })),
    ...(mine === undefined ? [] : [{ draft: { text: mine }, name: t("turn.together.mine") }]),
  ];
  return (
    <section aria-labelledby={heading} data-part="drafts" className="flex flex-col gap-2">
      <h3 id={heading} className="text-small font-medium text-pretty">
        {drafts.length === 0 ? t("turn.together.kept") : t("turn.together.drafts")}
      </h3>
      <ul className="flex flex-col divide-y divide-line rounded-control border border-line">
        {all.map(({ draft, name }) => (
          <li key={name} className="flex flex-wrap items-start justify-between gap-3 px-3 py-2">
            <div className="min-w-0 flex-1 basis-60">
              <p className="text-small text-ink-muted wrap-anywhere">{name}</p>
              <ContentText className="text-body wrap-anywhere">{draft.text}</ContentText>
            </div>
            <Button size="small" onClick={() => onPick(draft)}>
              {t("turn.together.use")}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

type FormsProps = Pick<SharedQuestionProps, "step" | "rows" | "seen" | "sending">;

/** Every employer whose form asks, each with its own tick and the way to its application. */
function Forms({ step, rows, seen, sending }: FormsProps) {
  const { t } = useTranslation();
  const hint = useId();
  return (
    <fieldset aria-describedby={hint} data-part="goes-to" className="flex min-w-0 flex-col gap-1">
      <legend className="text-small font-medium">{t("turn.together.goesTo")}</legend>
      <p id={hint} className="text-small text-pretty text-ink-muted">
        {t("turn.together.goesToHint")}
      </p>
      <ul className="mt-1 flex flex-col divide-y divide-line">
        {step.asks.map((ask) => {
          const row = rowOf(rows, ask);
          if (row === undefined) return null;
          const { company, role } = row;
          const key = askKey(ask);
          const name = (
            <span className="wrap-anywhere">
              <bdi className="text-body font-medium">{company === "" ? role : company}</bdi>
              {company === "" ? null : (
                <span className="block text-small text-ink-muted">
                  <bdi>{role}</bdi>
                </span>
              )}
              {seen.has(key) ? null : (
                <span className="block text-small text-pretty text-attention">
                  {t("turn.together.since")}
                </span>
              )}
            </span>
          );
          return (
            <li
              key={key}
              data-application={row.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2"
            >
              <CheckboxField
                label={name}
                checked={step.to.includes(ask)}
                disabled={sending}
                onCheckedChange={(on) => sharedDrafts.tick(ask, on)}
              />
              <PageLink
                icon={AppWindow}
                to={`workspace/${row.id}`}
                words={t("turn.openApplication")}
              />
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

interface FootProps extends Pick<SharedQuestionProps, "sending"> {
  readonly many: number;
  readonly text: string;
  readonly save: boolean;
  readonly onSave: (save: boolean) => void;
}

/** Whether to save the answer, asked once, and the button that says to how many forms it goes. */
function Foot({ many, text, save, onSave, sending }: FootProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const none = { off: undefined, busy: sending, reading: false, pastRoom: false };
  const why = useOffReason(
    offReasonOf({ ...none, pictured: false, max: ANSWER_MAX }, text),
    ANSWER_MAX,
  );
  const empty = text.trim() === "" ? t("turn.together.writeFirst") : undefined;
  const n = count(many, locale);
  const words =
    many === 0
      ? t("turn.together.sendNone")
      : sending
        ? t("turn.together.sending", { count: many, n })
        : t("turn.together.send", { count: many, n });
  const off = why ?? empty;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <CheckboxField
        label={t("question.save")}
        checked={save}
        disabled={sending}
        onCheckedChange={onSave}
      />
      <Button
        type="submit"
        kind="main"
        icon={Send}
        pointing
        className="ms-auto"
        title={off}
        aria-busy={sending}
        disabled={many === 0 || off !== undefined}
      >
        {words}
      </Button>
    </div>
  );
}

/** What the field holds: the person's words, or the draft that every ticked form shares. */
function useAnswer({ step, draft, seen }: Pick<SharedQuestionProps, "step" | "draft" | "seen">) {
  const { agreed, differ } = draftsFor(step.to, (ask) => ownWords(ask) ?? ask.draft);
  // The forms offer the same choices, in the words of the first.
  const options = step.asks[0]?.options ?? [];
  const text = draft?.text ?? agreed;
  // A field takes other words from outside only as a new one, and typing makes none.
  const field = draft?.field ?? `agreed ${agreed}`;
  const change = (next: Partial<SharedDraft>) => sharedDrafts.draft(step.same, seen, next);
  const pick: DraftsProps["onPick"] = ({ text: picked, asks }) => {
    const theirs = [...differ.map((one) => one.text), ...options, agreed, draft?.mine, ""];
    const from = asks?.[0];
    change({
      text: picked,
      from: from === undefined ? undefined : askKey(from),
      // What the person wrote stays to go back to.
      mine: theirs.includes(text.trim()) ? draft?.mine : text,
      field: `picked ${picked}`,
    });
  };
  const from = step.asks.find((ask) => askKey(ask) === draft?.from);
  const origin =
    from ?? (draft?.field === undefined && differ.length === 0 ? step.to[0] : undefined);
  return {
    text,
    options,
    differ,
    field,
    pick,
    write: (words: string) => change({ text: words, field }),
    onSave: (save: boolean) => change({ save }),
    original: origin?.original,
  };
}

function AnswerForm(props: SharedQuestionProps & { readonly prompt: string }) {
  const { step, rows, draft, seen, sending, send, prompt } = props;
  const { t } = useTranslation();
  const { text, options, differ, field, pick, write, onSave, original } = useAnswer(props);
  const save = draft?.save ?? false;
  return (
    <form
      data-part="answer"
      className="mt-3"
      onSubmit={(event) => {
        event.preventDefault();
        send(text.trim(), save);
      }}
    >
      {original === undefined ? null : <Original {...original} />}
      <fieldset disabled={sending} className="flex min-w-0 flex-col gap-4">
        <Drafts drafts={differ} rows={rows} mine={draft?.mine} onPick={pick} />
        {options.length === 0 ? null : (
          <QuestionOptions
            labelledBy={prompt}
            options={options}
            chosen={text}
            disabled={sending}
            onPick={(option) => pick({ text: option })}
          />
        )}
        <TextField
          key={field}
          label={options.length === 0 ? t("question.answer") : t("question.other")}
          defaultValue={options.includes(text) ? "" : text}
          multiline
          rows={options.length === 0 ? 3 : 2}
          onChange={write}
        />
        <Forms {...{ step, rows, seen, sending }} />
        <Foot many={step.to.length} {...{ text, save, sending }} onSave={onSave} />
      </fieldset>
    </form>
  );
}

export function SharedQuestion(props: SharedQuestionProps) {
  const { step } = props;
  const { t } = useTranslation();
  const locale = useLocale();
  const [title, prompt] = [useId(), useId()];
  const many = step.asks.length;
  return (
    <article
      aria-labelledby={title}
      tabIndex={-1}
      data-part="shared-question"
      // It takes no press for a moment as a form comes or goes, as the button's number changes.
      data-kept={step.asks.map(askKey).join(" ")}
      className={`${CARD} outline-none`}
    >
      <h3 id={title} className={`flex items-center gap-2 ${HEADING}`}>
        <Icon icon={MessageCircleQuestion} className="text-attention" />
        {t("turn.together.title", { count: many, n: count(many, locale) })}
      </h3>
      <ContentText id={prompt} className="mt-2 text-body wrap-anywhere">
        {step.asks[0]?.question ?? ""}
      </ContentText>
      <AnswerForm {...props} prompt={prompt} />
    </article>
  );
}
