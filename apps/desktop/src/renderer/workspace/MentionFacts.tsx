// All the agent is given of what a message mentions, read from the store as the agent's turn reads
// it (main/mention-view.ts), so the person sees what goes before they send it.
import type { Mention } from "@applycalm/core/mentions";
import type { TFunction } from "i18next";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ShownFacts } from "../../shared/mentions.ts";
import { type Locale, monthYear } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { statusWord } from "./words.ts";

interface MentionFactsProps {
  readonly application: string;
  readonly mention: Mention;
}

/** The facts, once they are read. */
function useFacts({ application, mention }: MentionFactsProps): ShownFacts | "failed" | undefined {
  const [facts, setFacts] = useState<ShownFacts | "failed">();
  useEffect(() => {
    let over = false;
    const keep = (read: ShownFacts | "failed") => {
      if (!over) setFacts(read);
    };
    const read = async () => {
      try {
        keep(await window.applycalm.mentionFacts({ application, mention }));
      } catch (error) {
        keep("failed");
        throw error;
      }
    };
    void read();
    return () => {
      over = true;
    };
  }, [application, mention]);
  return facts;
}

const TEXT = "min-w-0 wrap-anywhere whitespace-pre-wrap [unicode-bidi:plaintext]";

/** A name stands at the start of the list in either direction, whatever letters it has. */
const Name = ({ children }: { readonly children: string }) => (
  <span className="min-w-0 wrap-anywhere">
    <bdi dir="auto">{children}</bdi>
  </span>
);

interface FactProps {
  readonly name: string;
  readonly children: ReactNode;
}

function Fact({ name, children }: FactProps) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-small text-ink-muted">{name}</dt>
      <dd className="flex min-w-0 flex-col gap-1.5 text-body">{children}</dd>
    </div>
  );
}

type Application = Extract<ShownFacts, { readonly status: unknown }>;
type Entry = Extract<ShownFacts, { readonly entry: unknown }>["entry"];

function ApplicationFacts({ facts }: { readonly facts: Application }) {
  const { t } = useTranslation();
  const { role, company, status, savedAnswers } = facts;
  return (
    <>
      <Fact name={t("composer.mention.role")}>
        <Name>{role}</Name>
      </Fact>
      <Fact name={t("composer.mention.company")}>
        <Name>{company}</Name>
      </Fact>
      <Fact name={t("composer.mention.status")}>{statusWord(t, status)}</Fact>
      <Fact name={t("composer.mention.answers")}>
        {savedAnswers.length === 0 ? t("composer.mention.noAnswers") : null}
        {savedAnswers.map(({ question, answer }, at) => (
          // Two answers can have one question, in two languages, and none moves.
          <span key={at} className="flex flex-col">
            <span className={`${TEXT} font-medium`}>{question}</span>
            <span className={TEXT}>{answer}</span>
          </span>
        ))}
      </Fact>
    </>
  );
}

/** The entry's months as the profile says its years, or nothing without a date. */
function datesOf(t: TFunction, { startDate, endDate }: Entry, locale: Locale) {
  if (startDate === null) return endDate === null ? undefined : monthYear(endDate, locale);
  const from = monthYear(startDate, locale);
  return endDate === null
    ? t("profile.toNow", { from })
    : t("profile.years", { from, to: monthYear(endDate, locale) });
}

function EntryFacts({ entry }: { readonly entry: Entry }) {
  const { t } = useTranslation();
  const { title, org, bullets, skills, useInCvs } = entry;
  const dates = datesOf(t, entry, useLocale());
  return (
    <>
      <Fact name={t("composer.mention.title")}>
        <Name>{title}</Name>
      </Fact>
      {org === "" ? null : (
        <Fact name={t("composer.mention.org")}>
          <Name>{org}</Name>
        </Fact>
      )}
      {dates === undefined ? null : <Fact name={t("composer.mention.dates")}>{dates}</Fact>}
      {bullets.length === 0 ? null : (
        <Fact name={t("composer.mention.about")}>
          {bullets.map((line, at) => (
            // The lines of an entry never move, so a line's place names it.
            <span key={at} className={TEXT}>
              {line}
            </span>
          ))}
        </Fact>
      )}
      {skills.length === 0 ? null : (
        <Fact name={t("composer.mention.skills")}>
          {skills.map((skill, at) => (
            <Name key={at}>{skill}</Name>
          ))}
        </Fact>
      )}
      {useInCvs ? null : (
        <Fact name={t("composer.mention.cvs")}>{t("composer.mention.notInCvs")}</Fact>
      )}
    </>
  );
}

export function MentionFacts(props: MentionFactsProps) {
  const { t } = useTranslation();
  const facts = useFacts(props);
  if (facts === undefined)
    return (
      <p role="status" className="text-body text-ink-muted">
        {t("composer.mention.reading")}
      </p>
    );
  if (facts === "failed")
    return (
      <p role="alert" className="text-body text-danger">
        {t("composer.mention.failed")}
      </p>
    );
  if ("gone" in facts)
    return (
      <p role="status" className="text-body text-attention">
        {t("composer.mention.gone")}
      </p>
    );
  const other = facts.source === "application";
  return (
    <>
      <dl className="flex min-h-0 flex-col gap-2 overflow-y-auto">
        {other ? <ApplicationFacts facts={facts} /> : <EntryFacts entry={facts.entry} />}
      </dl>
      <p className="text-small text-ink-muted">
        {other ? `${t("composer.mention.leftOut")} ` : null}
        {t("composer.mention.readAgain")}
      </p>
    </>
  );
}
