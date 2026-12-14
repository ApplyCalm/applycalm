import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import {
  Archive,
  ArchiveRestore,
  Bookmark,
  Check,
  ClipboardCheck,
  FilePen,
  FileText,
  Minus,
  Plus,
  ScanSearch,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import { Fragment, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { clock, count } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import type { FeedItem, Local } from "../preview/model.ts";
import {
  Button,
  CheckboxField,
  ContentText,
  CutText,
  Dot,
  FOCUS,
  Icon,
  TextField,
} from "@applycalm/ui";
import { useAnswerDraft } from "./answer-draft.ts";
import { pressOnce } from "./choice-press.ts";
import { FormPicture } from "./FormPicture.tsx";
import { useFitPick, useRunActions } from "./run-actions.ts";
import { When } from "./When.tsx";
import { cvLanguageName } from "./words.ts";

export const CARD = "rounded-card border border-line bg-raised p-4";
export const HEADING = "text-heading font-medium";
const SUBHEADING = "text-small font-medium text-ink-muted";

type Item<K extends FeedItem["kind"]> = Extract<FeedItem, { kind: K }>;

/** The address the agent is about to fill, which the person confirms once per application. */
export function SiteCard({ item }: { readonly item: Item<"site"> }) {
  const { t } = useTranslation();
  const actions = useRunActions();
  const { domain } = item;
  const answer = (confirmed: boolean) =>
    actions === undefined || domain === undefined
      ? undefined
      : () => actions.answerSite(domain, confirmed);
  if (item.answer !== undefined) {
    const yes = item.answer === "yes";
    return (
      <p className="flex items-center gap-2 text-small">
        <When at={item.at} />
        <Icon icon={yes ? Check : X} className={yes ? "text-success" : "text-ink-muted"} />
        <span className="shrink-0">{yes ? t("site.confirmed") : t("site.refused")}</span>
        <bdi className="min-w-0 truncate text-ink-muted">{item.address}</bdi>
      </p>
    );
  }
  return (
    <article className={CARD}>
      <h2 className={HEADING}>{t("site.question")}</h2>
      {/* The host the person confirms shows whole, where no scroll hides its end. */}
      <p className="mt-3 text-body font-medium break-all">
        <bdi>{domain}</bdi>
      </p>
      {/* A long address scrolls inside, so the buttons stay close under the host. */}
      <div
        role="region"
        aria-label={t("site.address")}
        tabIndex={0}
        dir="ltr"
        className={`mt-2 max-h-32 overflow-y-auto rounded-control bg-sunken px-3 py-2 text-small break-all ${FOCUS}`}
      >
        {item.address}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button kind="main" icon={ShieldCheck} onClick={answer(true)}>
          {t("site.confirm")}
        </Button>
        <Button onClick={answer(false)}>{t("site.reject")}</Button>
      </div>
    </article>
  );
}

function Points({ points, good }: { readonly points: readonly Local[]; readonly good: boolean }) {
  const language = useLanguage();
  return (
    <ul className="mt-1 flex flex-col gap-1">
      {points.map((point) => (
        <li key={point.en} className="flex gap-2 text-body">
          <Icon
            icon={good ? Plus : Minus}
            className={`mt-1 ${good ? "text-success" : "text-attention"}`}
          />
          {point[language]}
        </li>
      ))}
    </ul>
  );
}

function Reasons({ reasons }: { readonly reasons: readonly Local[] }) {
  const language = useLanguage();
  return (
    <ul className="mt-1 flex flex-col gap-1">
      {reasons.map((reason) => (
        <li key={reason.en} className="flex gap-2 text-body">
          <Icon icon={Check} className="mt-1 text-ink-muted" />
          {reason[language]}
        </li>
      ))}
    </ul>
  );
}

interface CvChoiceProps {
  readonly item: Item<"fit">;
  readonly chosen: string;
  readonly choose: (cv: string) => void;
}

/**
 * The person's CVs as one choice, the one the agent proposes chosen at first, and why it
 * proposes that one. "Tailor and fill" confirms the choice (PRD, Journey B step 4).
 */
function CvChoice({ item, chosen, choose }: CvChoiceProps) {
  const { t } = useTranslation();
  const label = useId();
  const proposed = item.cvs.find((cv) => cv.id === item.cv);
  return (
    <>
      <h3 id={label} className={`mt-3 ${SUBHEADING}`}>
        {t("fit.cv")}
      </h3>
      <RadioGroup
        aria-labelledby={label}
        value={chosen}
        onValueChange={(value) => choose(value)}
        className="mt-1 flex flex-col gap-1"
      >
        {item.cvs.map((cv) => (
          <Radio.Root
            key={cv.id}
            value={cv.id}
            className={`group flex items-center gap-3 rounded-control border border-line px-3 py-2 text-start data-checked:border-accent data-checked:bg-accent-soft ${FOCUS}`}
          >
            <span className="grid size-4 shrink-0 place-items-center rounded-full border border-line-strong group-data-checked:border-accent">
              <Radio.Indicator className="size-2 rounded-full bg-accent" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="flex items-baseline gap-3">
                <CutText text={cv.name} className="min-w-0 flex-1 text-body font-medium" />
                {cv.id === item.cv ? (
                  <span className="shrink-0 text-small text-ink-muted">{t("fit.proposed")}</span>
                ) : null}
              </span>
              <span className="flex min-w-0 items-center gap-2 text-small text-ink-muted">
                <span className="shrink-0">{cvLanguageName(t, cv.language)}</span>
                <Dot />
                <CutText text={cv.headline} className="min-w-0" />
              </span>
            </span>
          </Radio.Root>
        ))}
      </RadioGroup>
      {proposed === undefined ? null : (
        <h3 className={`mt-3 ${SUBHEADING}`}>{t("fit.why", { cv: proposed.name })}</h3>
      )}
      <Reasons reasons={item.reasons} />
    </>
  );
}

/** The CV the person chose for the job, once the card is settled. */
function ChosenCv({ item }: { readonly item: Item<"fit"> }) {
  const { t } = useTranslation();
  const chosen = item.cvs.find((cv) => cv.id === item.cv);
  if (chosen === undefined) return null;
  return (
    <p className="mt-3 flex items-center gap-2 text-body">
      <Icon icon={FileText} className="text-ink-muted" />
      <span className="text-small text-ink-muted">{t("fit.cv")}</span>
      <bdi data-cv="" className="font-medium">
        {chosen.name}
      </bdi>
    </p>
  );
}

/** What the person chose on the card: Tailor and fill, or Skip, which archived the application. */
function FitAnswer({ skipped }: { readonly skipped: boolean }) {
  const { t } = useTranslation();
  return (
    <p className="mt-4 flex items-center gap-2 text-small text-ink-muted">
      <Icon icon={skipped ? Archive : Check} className={skipped ? "" : "text-success"} />
      {skipped ? t("fit.skipped") : t("fit.chosen")}
    </p>
  );
}

/** The card waits again, as the person moved the application they skipped back into work. */
function FitReopened() {
  const { t } = useTranslation();
  return (
    <p className="mt-4 flex items-baseline gap-2 text-small text-ink-muted">
      <Icon icon={ArchiveRestore} className="mt-0.5 shrink-0 self-start" />
      <span>{t("fit.reopened")}</span>
    </p>
  );
}

/** The CV part of the card: the choice while the card waits, the chosen CV, or none after Skip or closing. */
function FitCv(props: CvChoiceProps) {
  if (props.item.skipped === true) return null;
  if (props.item.chosen) return <ChosenCv item={props.item} />;
  return props.item.closed === true ? null : <CvChoice {...props} />;
}

/** Tailor and fill, with the CV the person kept, and Skip. */
function FitButtons({ chosen }: { readonly chosen: string }) {
  const { t } = useTranslation();
  const actions = useRunActions();
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      <Button
        kind="main"
        icon={FilePen}
        onClick={actions === undefined ? undefined : () => actions.chooseCv(chosen)}
      >
        {t("fit.tailor")}
      </Button>
      <Button onClick={actions?.skip}>{t("fit.skip")}</Button>
    </div>
  );
}

/**
 * The CV for the job, what matches and what is missing, and the choice to prepare the
 * application or skip it.
 */
export function FitCard({ item }: { readonly item: Item<"fit"> }) {
  const { t } = useTranslation();
  const skipped = item.skipped === true;
  const [chosen, choose] = useFitPick(item.cv);
  return (
    <article className={CARD}>
      <h2 className={HEADING}>{t("fit.title")}</h2>
      <FitCv item={item} chosen={chosen} choose={choose} />
      <h3 className={`mt-3 ${SUBHEADING}`}>{t("fit.strengths")}</h3>
      <Points points={item.strengths} good />
      <h3 className={`mt-3 ${SUBHEADING}`}>{t("fit.gaps")}</h3>
      <Points points={item.gaps} good={false} />
      {item.reopened === true ? <FitReopened /> : null}
      {item.chosen || skipped ? (
        <FitAnswer skipped={skipped} />
      ) : item.closed === true ? null : (
        <FitButtons chosen={chosen} />
      )}
    </article>
  );
}

function Answered({ item }: { readonly item: Item<"question"> }) {
  const { t } = useTranslation();
  const language = useLanguage();
  return (
    <>
      <div className="mt-3 border-s-2 border-line-strong ps-3">
        <ContentText className="text-body">{item.draft}</ContentText>
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-x-3 text-small text-ink-muted">
        {item.sentAt === undefined
          ? null
          : t("question.sentAt", { time: clock(item.sentAt, language) })}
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

/**
 * The person's answer, the agent's draft at first, and whether to save it for later applications,
 * which a question about this job only does not offer. The header's Go to question finds it. Both
 * stay as the person left them when they open another application and come back.
 */
function AnswerForm({ item }: { readonly item: Item<"question"> }) {
  const { t } = useTranslation();
  const actions = useRunActions();
  const { number } = item;
  const { text, save, write, tick, sent } = useAnswerDraft(number, item.draft);
  const send = () => {
    if (actions === undefined || number === undefined) return;
    // The draft goes once the answer is kept: one not kept stays, as the field still shows it.
    void actions.answerQuestion(number, text.trim(), save).then(sent);
  };
  return (
    <form
      data-part="answer"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
      className="mt-3 flex flex-col gap-3"
    >
      <TextField
        label={t("question.answer")}
        defaultValue={text}
        multiline
        rows={5}
        onChange={write}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        {item.saveable === false ? null : (
          <CheckboxField label={t("question.save")} defaultChecked={save} onCheckedChange={tick} />
        )}
        <Button type="submit" kind="main" icon={Send} pointing disabled={text.trim() === ""}>
          {t("question.send")}
        </Button>
      </div>
    </form>
  );
}

/**
 * A held question's answer, Yes or No alone, which sends at once as a single choice in T3 Code's
 * question panel does. No words of an answer could give the field it holds (Question 79). Save
 * stays as the person left it when they open another application and come back.
 */
function ChoiceForm({ item }: { readonly item: Item<"question"> }) {
  const { t } = useTranslation();
  const actions = useRunActions();
  const { number } = item;
  const { save, tick, sent: answered } = useAnswerDraft(number, "");
  const [sent, setSent] = useState(false);
  const pressed = useRef(false);
  const send = (choice: "yes" | "no") => {
    if (actions === undefined || number === undefined) return;
    void pressOnce(pressed, setSent, () =>
      actions.answerChoice(number, choice, save).then(answered),
    );
  };
  return (
    <div data-part="answer" className="mt-3 flex flex-wrap items-center justify-between gap-3">
      {item.saveable === false ? null : (
        <CheckboxField label={t("question.save")} defaultChecked={save} onCheckedChange={tick} />
      )}
      <div className="flex gap-2">
        <Button data-choice disabled={sent} onClick={() => send("yes")}>
          {t("question.yes")}
        </Button>
        <Button disabled={sent} onClick={() => send("no")}>
          {t("question.no")}
        </Button>
      </div>
    </div>
  );
}

/** A question the agent could not answer from the profile, with a draft to edit. */
export function QuestionCard({ item }: { readonly item: Item<"question"> }) {
  const { t } = useTranslation();
  const form = item.yesNo === true ? <ChoiceForm item={item} /> : <AnswerForm item={item} />;
  return (
    <article className={CARD}>
      <h2 className={HEADING}>{t("question.title")}</h2>
      <ContentText className="mt-2 text-body">{item.question}</ContentText>
      {item.sentAt === undefined ? form : <Answered item={item} />}
    </article>
  );
}

/** The second moment: the filled form waits for the person, with a folded corner from the logo. */
export function ReadyCard({ item }: { readonly item: Item<"ready"> }) {
  const { t } = useTranslation();
  const language = useLanguage();
  const actions = useRunActions();
  const [notOpen, setNotOpen] = useState(false);
  const review = () => void actions?.reviewForm().then((shown) => setNotOpen(!shown));
  const facts = [
    { key: "filled", name: t("ready.filled"), value: count(item.filled, language) },
    { key: "profile", name: t("ready.fromProfile"), value: count(item.fromProfile, language) },
    { key: "saved", name: t("ready.fromSaved"), value: count(item.fromSaved, language) },
    { key: "answered", name: t("ready.answered"), value: count(item.answered, language) },
  ];
  return (
    <article className={`relative ${CARD}`}>
      <span aria-hidden="true" className="fold" />
      <div className="flex gap-4">
        <div className="min-w-0 flex-1">
          <h2 className={`flex items-center gap-2 ${HEADING}`}>
            <Icon icon={ClipboardCheck} className="text-accent" />
            {t("status.ready")}
          </h2>
          <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-small">
            {facts.map((fact) => (
              <Fragment key={fact.key}>
                <dt className="text-ink-muted">{fact.name}</dt>
                <dd className="text-end tabular-nums">{fact.value}</dd>
              </Fragment>
            ))}
          </dl>
          {item.file === undefined ? null : (
            <>
              <p className="mt-3 text-small text-ink-muted">{t("ready.attached")}</p>
              <CutText text={item.file} className="block text-small" />
            </>
          )}
        </div>
        <FormPicture at={item.picture} />
      </div>
      {/* Only the card of the form that waits now leads: an older one is a record of the run. */}
      <Button
        kind={item.waits ? "main" : "quiet"}
        icon={ScanSearch}
        className="mt-4"
        onClick={review}
      >
        {t("ready.review")}
      </Button>
      {notOpen ? (
        <p role="status" className="mt-2 text-small text-ink-muted">
          {t("ready.notOpen")}
        </p>
      ) : null}
    </article>
  );
}
