import { Checkbox } from "@base-ui/react/checkbox";
import {
  Bookmark,
  Check,
  ClipboardCheck,
  FilePen,
  Minus,
  Plus,
  ScanSearch,
  Send,
  ShieldCheck,
} from "lucide-react";
import { Fragment, useId } from "react";
import { useTranslation } from "react-i18next";
import { clock, count } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import type { FeedItem, Local } from "../preview/model.ts";
import { Button, FOCUS } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { When } from "./When.tsx";

const CARD = "rounded-card border border-line bg-raised p-4";
const HEADING = "text-heading font-medium";
const SUBHEADING = "text-small font-medium text-ink-muted";

type Item<K extends FeedItem["kind"]> = Extract<FeedItem, { kind: K }>;

/** The address the agent is about to fill, which the person confirms once per application. */
export function SiteCard({ item }: { readonly item: Item<"site"> }) {
  const { t } = useTranslation();
  if (item.confirmed) {
    return (
      <p className="flex items-center gap-2 text-small">
        <When at={item.at} />
        <Icon icon={Check} className="text-success" />
        <span className="shrink-0">{t("site.confirmed")}</span>
        <bdi className="min-w-0 truncate text-ink-muted">{item.address}</bdi>
      </p>
    );
  }
  return (
    <article className={CARD}>
      <h2 className={HEADING}>{t("site.question")}</h2>
      <p dir="ltr" className="mt-3 rounded-control bg-sunken px-3 py-2 text-small break-all">
        {item.address}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button kind="main" icon={ShieldCheck}>
          {t("site.confirm")}
        </Button>
        <Button>{t("site.reject")}</Button>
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

/** What matches and what is missing, and the choice to prepare the application or skip it. */
export function FitCard({ item }: { readonly item: Item<"fit"> }) {
  const { t } = useTranslation();
  return (
    <article className={CARD}>
      <h2 className={HEADING}>{t("fit.title")}</h2>
      <h3 className={`mt-3 ${SUBHEADING}`}>{t("fit.strengths")}</h3>
      <Points points={item.strengths} good />
      <h3 className={`mt-3 ${SUBHEADING}`}>{t("fit.gaps")}</h3>
      <Points points={item.gaps} good={false} />
      {item.chosen ? (
        <p className="mt-4 flex items-center gap-2 text-small text-ink-muted">
          <Icon icon={Check} className="text-success" />
          {t("fit.chosen")}
        </p>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button kind="main" icon={FilePen}>
            {t("fit.tailor")}
          </Button>
          <Button>{t("fit.skip")}</Button>
        </div>
      )}
    </article>
  );
}

function Answered({ item }: { readonly item: Item<"question"> }) {
  const { t } = useTranslation();
  const language = useLanguage();
  return (
    <>
      <p dir="auto" className="mt-3 border-s-2 border-line-strong ps-3 text-body">
        {item.draft}
      </p>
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

function AnswerForm({ item }: { readonly item: Item<"question"> }) {
  const { t } = useTranslation();
  const saveId = useId();
  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <label htmlFor="answer" className={`mt-3 block ${SUBHEADING}`}>
        {t("question.answer")}
      </label>
      <textarea
        id="answer"
        dir="auto"
        rows={5}
        defaultValue={item.draft}
        className={`mt-1 block w-full resize-y rounded-control border border-line-strong bg-surface px-3 py-2 text-body ${FOCUS}`}
      />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-small">
          <Checkbox.Root
            id={saveId}
            className={`grid size-4 place-items-center rounded-chip border border-line-strong bg-surface data-checked:border-accent data-checked:bg-accent data-checked:text-on-accent ${FOCUS}`}
          >
            <Checkbox.Indicator>
              <Icon icon={Check} className="size-3" />
            </Checkbox.Indicator>
          </Checkbox.Root>
          <label htmlFor={saveId}>{t("question.save")}</label>
        </span>
        <Button type="submit" kind="main" icon={Send} pointing>
          {t("question.send")}
        </Button>
      </div>
    </form>
  );
}

/** A question the agent could not answer from the profile, with a draft to edit. */
export function QuestionCard({ item }: { readonly item: Item<"question"> }) {
  const { t } = useTranslation();
  return (
    <article className={CARD}>
      <h2 className={HEADING}>{t("question.title")}</h2>
      <p dir="auto" className="mt-2 text-body">
        {item.question}
      </p>
      {item.sentAt === undefined ? <AnswerForm item={item} /> : <Answered item={item} />}
    </article>
  );
}

/** A small drawing of the filled form, for the Ready-to-submit card. */
function FormPicture() {
  const { t } = useTranslation();
  const rows = ["w-3/4", "w-full", "w-full", "w-2/3", "w-full"];
  return (
    <div
      role="img"
      aria-label={t("ready.picture")}
      className="flex w-24 shrink-0 flex-col gap-1.5 rounded-chip border border-line bg-paper p-2"
    >
      <span className="h-1.5 w-1/2 rounded-full bg-line-strong" />
      {rows.map((width, index) => (
        <span
          key={`${width}-${index}`}
          className={`h-3 ${width} rounded-chip border border-line bg-surface`}
        />
      ))}
      <span className="mt-1 h-3 w-1/3 rounded-chip bg-ink" />
    </div>
  );
}

/** The second moment: the filled form waits for the person, with a folded corner from the logo. */
export function ReadyCard({ item }: { readonly item: Item<"ready"> }) {
  const { t } = useTranslation();
  const language = useLanguage();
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
          <p className="mt-3 text-small text-ink-muted">{t("ready.attached")}</p>
          <bdi className="block truncate text-small">{item.file}</bdi>
        </div>
        <FormPicture />
      </div>
      <Button
        icon={ScanSearch}
        className="mt-4"
        onClick={() => document.querySelector<HTMLElement>("[data-part=page]")?.focus()}
      >
        {t("ready.review")}
      </Button>
    </article>
  );
}
