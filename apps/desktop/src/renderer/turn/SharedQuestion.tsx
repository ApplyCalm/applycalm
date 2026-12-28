// One question that several forms ask, with one place for the answer and a tick for each form the
// agent uses it in. A press on a choice picks it, and the button alone gives the answer, as it says
// for how many forms.
import { Button, ContentText, Icon, TextField } from "@applycalm/ui";
import { Check, MessageCircleQuestion } from "lucide-react";
import { type RefObject, useId, useRef } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { count } from "../format.ts";
import type { WaitingJob } from "../frame/waiting-now.ts";
import { useLocale } from "../i18n.ts";
import { CARD, HEADING } from "../workspace/Cards.tsx";
import { Original } from "../workspace/QuestionCard.tsx";
import { QuestionOptions } from "../workspace/QuestionOptions.tsx";
import { useNames } from "./form-names.ts";
import {
  askKey,
  comparedIn,
  type DraftFor,
  draftsFor,
  type TogetherStep,
} from "./question-steps.ts";
import { ownWords, type SharedDraft, sharedDrafts } from "./shared-drafts.ts";
import { SharedFoot } from "./SharedFoot.tsx";
import { SharedForms } from "./SharedForms.tsx";

interface SharedQuestionProps {
  readonly step: TogetherStep;
  readonly rows: readonly WaitingJob[];
  /** What the person began, if anything. */
  readonly draft: SharedDraft | undefined;
  /** The forms that asked as the card came up, by askKey. */
  readonly seen: ReadonlySet<string>;
  /** How many forms are done while the answer is on its way. */
  readonly done: number | undefined;
  /** An answer that failed goes to its form once more. */
  readonly retrying: boolean;
  readonly send: (text: string, save: boolean) => void;
}

interface DraftsProps extends Pick<SharedQuestionProps, "rows"> {
  readonly drafts: readonly DraftFor[];
  readonly mine: readonly string[];
  /** Whether these words are the answer now. */
  readonly inUse: (text: string) => boolean;
  readonly onPick: (text: string, draft?: DraftFor) => void;
}

/** Why there is a list, as the agent's drafts and the person's own words differ in other ways. */
function useWhy({ drafts }: Pick<DraftsProps, "drafts">): string {
  const { t } = useTranslation();
  if (drafts.length === 0) return t("turn.together.kept");
  if (drafts.some(({ own }) => own)) return t("turn.together.mixed");
  return drafts.length === 1 ? t("turn.together.oneDraft") : t("turn.together.drafts");
}

/** The answers there are for each employer, to start from one. None is in the field unseen. */
function Drafts({ drafts, rows, mine, inUse, onPick }: DraftsProps) {
  const { t } = useTranslation();
  const names = useNames(rows);
  const heading = useId();
  const why = useWhy({ drafts });
  const listed = drafts.map((draft) => {
    const [many, by] = [draft.asks.length, names(draft.asks)];
    const name = draft.own
      ? t("turn.together.yoursFor", { count: many, names: by })
      : t("turn.together.draftFor", { count: many, names: by });
    const [first] = draft.asks;
    const key = `${String(draft.own)} ${first === undefined ? "" : askKey(first)}`;
    return { key, name, text: draft.text, pick: () => onPick(draft.text, draft) };
  });
  const before = mine
    .filter((text) => !drafts.some((draft) => draft.own && draft.text === text.trim()))
    .map((text) => ({
      key: `mine ${text}`,
      name: t("turn.together.mine"),
      text,
      pick: () => onPick(text),
    }));
  const all = [...listed, ...before];
  if (all.length === 0) return null;
  return (
    <section aria-labelledby={heading} data-part="drafts" className="flex flex-col gap-2">
      <h3 id={heading} className="text-small font-medium text-pretty">
        {why}
      </h3>
      <ul className="flex flex-col divide-y divide-line rounded-control border border-line">
        {all.map(({ key, name, text, pick }, at) => (
          <li key={key} className="flex flex-wrap items-start justify-between gap-3 px-3 py-2">
            <div className="min-w-0 flex-1 basis-60">
              <p id={`${heading}-for-${at}`} className="text-small text-ink-muted wrap-anywhere">
                {name}
              </p>
              <ContentText className="text-body wrap-anywhere">{text}</ContentText>
            </div>
            {inUse(text) ? (
              <p className="flex min-h-8 items-center gap-1.5 text-small text-ink-muted">
                <Icon icon={Check} className="text-success" />
                {t("turn.together.inUse")}
              </p>
            ) : (
              <Button
                size="small"
                id={`${heading}-use-${at}`}
                aria-labelledby={`${heading}-use-${at} ${heading}-for-${at}`}
                onClick={pick}
              >
                {t("turn.together.use")}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What the field holds: the person's words, or the draft that every ticked form shares. */
function useAnswer({ step, draft, seen }: Pick<SharedQuestionProps, "step" | "draft" | "seen">) {
  const { same, asks, to } = step;
  const { agreed, differ } = draftsFor(step, (ask) => {
    const own = ownWords(ask);
    return { text: own ?? ask.draft, own: own !== undefined };
  });
  const compared = comparedIn(asks);
  // The forms offer the same choices, in the words of the first.
  const options = asks[0]?.options ?? [];
  const text = draft?.text ?? agreed;
  // A field takes other words from outside only as a new one, and typing makes none.
  const start = `agreed ${agreed}`;
  const field = draft?.field ?? start;
  const from = field === start ? to[0] : asks.find((ask) => askKey(ask) === draft?.from);
  return {
    text,
    options,
    differ,
    field,
    chosen: options.find((option) => compared(option) === compared(text)),
    inUse: (words: string) => compared(words) === compared(text),
    pick: (words: string, of?: DraftFor) => {
      const [first] = of?.own === false ? of.asks : [];
      sharedDrafts.put(same, seen, words, first && askKey(first));
    },
    write: (words: string) => sharedDrafts.write(same, seen, words, field),
    onSave: (save: boolean) => sharedDrafts.save(same, seen, save),
    // Words the person wrote on a form's own card came from no saved answer.
    original:
      from === undefined || text.trim() === "" || ownWords(from) !== undefined
        ? undefined
        : from.original,
  };
}

interface ChoicesProps {
  /** The id of the question's words. */
  readonly prompt: string;
  readonly options: readonly string[];
  readonly chosen: string | undefined;
  readonly sending: boolean;
  readonly onPick: (option: string) => void;
}

/** What the forms offer. On a form's own card a press sends at once, so a line says it does not here. */
function Choices({ prompt, options, chosen = "", sending, onPick }: ChoicesProps) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-1">
      <QuestionOptions
        labelledBy={prompt}
        options={options}
        chosen={chosen}
        disabled={sending}
        onPick={onPick}
      />
      <p className="text-small text-pretty text-ink-muted">{t("turn.together.onlyPicks")}</p>
    </div>
  );
}

/** Puts the focus where the picked words stand now, as the button that picked them is gone. */
const focusPicked = (form: RefObject<HTMLFormElement | null>) =>
  form.current?.querySelector<HTMLElement>("[data-choice][aria-pressed=true], textarea")?.focus();

function AnswerForm(props: SharedQuestionProps & { readonly prompt: string }) {
  const { step, rows, draft, seen, done, retrying, send, prompt } = props;
  const { t } = useTranslation();
  const form = useRef<HTMLFormElement>(null);
  const { text, options, chosen, differ, field, inUse, pick, write, onSave, original } =
    useAnswer(props);
  const save = draft?.save ?? false;
  const sending = done !== undefined;
  const free = options.length === 0;
  // A pick changes this part, so it stands under all that is picked, and nothing moves under a press.
  const start = (
    <>
      <Drafts
        drafts={differ}
        rows={rows}
        mine={draft?.mine ?? []}
        inUse={inUse}
        onPick={(words, of) => {
          flushSync(() => pick(words, of));
          focusPicked(form);
        }}
      />
      {original === undefined ? null : <Original {...original} />}
    </>
  );
  return (
    <form
      ref={form}
      data-part="answer"
      className="mt-3"
      onSubmit={(event) => {
        event.preventDefault();
        send(text.trim(), save);
      }}
    >
      <fieldset disabled={sending} className="flex min-w-0 flex-col gap-4">
        {free ? start : <Choices {...{ prompt, options, chosen, sending }} onPick={pick} />}
        <TextField
          key={field}
          label={free ? t("question.answer") : t("question.other")}
          defaultValue={chosen === undefined ? text : ""}
          description={t("turn.together.files")}
          multiline
          rows={free ? 3 : 2}
          onChange={write}
        />
        {free ? null : start}
        <SharedForms {...{ step, rows, seen, sending }} />
        <SharedFoot many={step.to.length} {...{ text, save, done, retrying, onSave }} />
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
