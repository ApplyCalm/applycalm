import type { TFunction } from "i18next";
import { Pencil, Plus } from "lucide-react";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { Frame } from "../frame/Frame.tsx";
import { PageHeader } from "../frame/PageHeader.tsx";
import { year } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import { PROFILE } from "../preview/data/profile.ts";
import type { Job } from "../preview/model.ts";
import type { Language } from "../../shared/settings.ts";
import { Button, FOCUS } from "../ui/Button.tsx";
import { ContentText } from "../ui/ContentText.tsx";
import { Dot } from "../ui/Dot.tsx";
import { Icon } from "../ui/Icon.tsx";
import type { SettingsState } from "../use-settings.ts";

/** When a job ran, such as "2019 to 2022", or "2022 to now" for the job the person holds. */
export function years(t: TFunction, language: Language, from: number, to?: number): string {
  if (to === undefined) return t("profile.toNow", { from: year(from, language) });
  return t("profile.years", { from: year(from, language), to: year(to, language) });
}

function Fact({ name, children }: { readonly name: string; readonly children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-small text-ink-muted">{name}</dt>
      <dd className="text-body">{children}</dd>
    </div>
  );
}

function Contact() {
  const { t } = useTranslation();
  return (
    <section>
      <p className="text-title font-semibold">{PROFILE.name}</p>
      <p className="text-body text-ink-muted">{PROFILE.headline}</p>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3">
        <Fact name={t("profile.email")}>
          <bdi dir="ltr">{PROFILE.email}</bdi>
        </Fact>
        <Fact name={t("profile.phone")}>
          <bdi dir="ltr">{PROFILE.phone}</bdi>
        </Fact>
        <Fact name={t("profile.place")}>
          <bdi>{PROFILE.place}</bdi>
        </Fact>
        <Fact name={t("profile.website")}>
          <bdi dir="ltr">{PROFILE.website}</bdi>
        </Fact>
        <Fact name={t("profile.rightToWork")}>
          <bdi>{PROFILE.rightToWork}</bdi>
        </Fact>
        <Fact name={t("profile.notice")}>
          <bdi>{PROFILE.notice}</bdi>
        </Fact>
        <Fact name={t("profile.languages")}>
          <ul>
            {PROFILE.languages.map((spoken) => (
              <li key={spoken}>
                <bdi>{spoken}</bdi>
              </li>
            ))}
          </ul>
        </Fact>
      </dl>
    </section>
  );
}

function Chips({ names }: { readonly names: readonly string[] }) {
  return (
    <ul className="flex flex-wrap gap-1">
      {names.map((name) => (
        <li key={name} className="rounded-chip border border-line px-1.5 text-meta text-ink-muted">
          <bdi>{name}</bdi>
        </li>
      ))}
    </ul>
  );
}

/** One job and its entries. Each entry carries the name a tailored CV line cites it by. */
function JobEntries({ job }: { readonly job: Job }) {
  const { t } = useTranslation();
  const language = useLanguage();
  return (
    <div className="mt-4">
      <h3
        data-entry={`${job.company} · ${job.role}`}
        className="flex flex-wrap items-center gap-x-2 text-body font-medium"
      >
        <bdi>{job.company}</bdi>
        <Dot />
        <bdi className="font-normal text-ink-muted">{job.role}</bdi>
        <Dot />
        <span className="font-normal text-ink-muted">{years(t, language, job.from, job.to)}</span>
      </h3>
      <ul className="mt-2 flex flex-col divide-y divide-line rounded-card border border-line bg-raised">
        {job.entries.map((entry) => (
          <li
            key={entry.id}
            data-entry={`${job.company} · ${entry.name}`}
            className="flex items-start gap-4 px-4 py-3"
          >
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p className="text-body font-medium">
                <bdi>{entry.name}</bdi>
              </p>
              <ContentText className="text-small text-ink-muted">{entry.text}</ContentText>
              <Chips names={entry.skills} />
            </div>
            <a
              href={`#preview/profile/${entry.id}`}
              aria-label={t("profile.editEntry", { entry: entry.name })}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control px-2 text-small text-ink hover:bg-sunken ${FOCUS}`}
            >
              <Icon icon={Pencil} />
              {t("profile.edit")}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="text-heading font-medium">
        {title}
      </h2>
      {children}
    </section>
  );
}

interface ProfileProps {
  readonly route: string;
  readonly state: SettingsState;
}

/**
 * My profile, the record of DESIGN.md step 4: the person's verified facts. Every line of a
 * tailored CV points to one of its entries (README, Principles).
 */
export function Profile({ route, state }: ProfileProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  return (
    <Frame screen={route} current="profile" state={state}>
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader title={t("frame.profile")}>
          <Button kind="main" icon={Plus}>
            {t("profile.addEntry")}
          </Button>
        </PageHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-3xl flex-col gap-8 px-6 py-6">
            <Contact />
            <Section title={t("profile.experience")}>
              {PROFILE.jobs.map((job) => (
                <JobEntries key={job.company} job={job} />
              ))}
            </Section>
            <Section title={t("profile.education")}>
              <ul className="mt-2 flex flex-col gap-1">
                {PROFILE.studies.map((study) => (
                  <li key={study.what} className="flex flex-wrap items-center gap-x-2 text-body">
                    <bdi>{study.what}</bdi>
                    <Dot />
                    <bdi className="text-ink-muted">{study.where}</bdi>
                    <Dot />
                    <span className="text-ink-muted">
                      {years(t, language, study.from, study.to)}
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
            <Section title={t("profile.skills")}>
              <div className="mt-2">
                <Chips names={PROFILE.skills} />
              </div>
            </Section>
          </div>
        </div>
      </div>
    </Frame>
  );
}
