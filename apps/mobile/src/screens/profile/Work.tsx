// The jobs, entries, studies and certifications of My profile, as rows that open their forms.
import type { PhoneProfile } from "@applycalm/core/phone-link/profile";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { isolated, joined } from "../../isolated.ts";
import { AddRow } from "../../parts/AddRow.tsx";
import { Card } from "../../parts/Card.tsx";
import { LinkRow } from "../../parts/LinkRow.tsx";
import { SectionTitle } from "../../parts/SectionTitle.tsx";
import { useLanguage } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { None } from "./Facts.tsx";
import type { Opens } from "./opens.ts";
import { jobYears } from "./profile-words.ts";

const given = (words: readonly (string | undefined)[]): string[] =>
  words.flatMap((word) => (word === undefined || word === "" ? [] : [word]));

type Job = PhoneProfile["jobs"][number];

/** One job with its entries under it, and the way to add another. */
function JobCard({ job, opens }: { readonly job: Job } & Opens) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { id, company, role, work, entries } = job;
  const nothing = work !== true && entries.length === 0;
  return (
    <Card>
      <LinkRow
        strong
        label={role}
        note={joined(given([company, jobYears(t, job)]), language)}
        hint={t("profile.editJob")}
        onPress={() => opens({ kind: "job", id })}
      />
      {work === true ? (
        <LinkRow
          label={t("profile.workAs", { role: isolated(role) })}
          onPress={() => opens({ kind: "work", id })}
        />
      ) : null}
      {nothing ? <None>{t("profile.noEntries")}</None> : null}
      {entries.map((entry) => (
        <LinkRow
          key={entry.id}
          label={entry.name}
          note={entry.keptOut === true ? t("profile.keptOut") : undefined}
          hint={t("profile.editEntry")}
          onPress={() => opens({ kind: "entry", id: entry.id })}
        />
      ))}
      <AddRow
        label={t("profile.addEntry")}
        hint={t("profile.addEntryTo", { role: isolated(role), company: isolated(company) })}
        onPress={() => opens({ kind: "entry", id: null, job: id })}
      />
    </Card>
  );
}

export function Jobs({ jobs, opens }: Pick<PhoneProfile, "jobs"> & Opens) {
  const { t } = useTranslation();
  return (
    <View style={{ gap: SPACE.s }}>
      <SectionTitle>{t("profile.experience")}</SectionTitle>
      <View style={{ gap: SPACE.m }}>
        {jobs.map((job) => (
          <JobCard key={job.id} {...{ job, opens }} />
        ))}
        <Card>
          {jobs.length === 0 ? <None>{t("profile.noJobs")}</None> : null}
          <AddRow label={t("profile.addJob")} onPress={() => opens({ kind: "job", id: null })} />
        </Card>
      </View>
    </View>
  );
}

/** The entries an import saved at a company with no job on the profile. */
export function Others({ others, opens }: Pick<PhoneProfile, "others"> & Opens) {
  const { t } = useTranslation();
  const language = useLanguage();
  if (others.length === 0) return null;
  const about = ({ company, keptOut }: PhoneProfile["others"][number]) => {
    const words = given([company, keptOut === true ? t("profile.keptOut") : undefined]);
    return words.length === 0 ? undefined : joined(words, language);
  };
  return (
    <Card title={t("profile.others")}>
      {others.map((entry) => (
        <LinkRow
          key={entry.id}
          label={entry.name}
          note={about(entry)}
          hint={t("profile.editEntry")}
          onPress={() => opens({ kind: "entry", id: entry.id })}
        />
      ))}
    </Card>
  );
}

export function Studies({ studies, opens }: Pick<PhoneProfile, "studies"> & Opens) {
  const { t } = useTranslation();
  const language = useLanguage();
  return (
    <Card title={t("profile.education")}>
      {studies.length === 0 ? <None>{t("profile.noStudies")}</None> : null}
      {studies.map(({ id, what, where, ...years }) => (
        <LinkRow
          key={id}
          label={what}
          note={joined(given([where, jobYears(t, years)]), language)}
          hint={t("profile.editStudy")}
          onPress={() => opens({ kind: "study", id })}
        />
      ))}
      <AddRow label={t("profile.addStudy")} onPress={() => opens({ kind: "study", id: null })} />
    </Card>
  );
}

export function Certifications({
  certifications,
  opens,
}: Pick<PhoneProfile, "certifications"> & Opens) {
  const { t } = useTranslation();
  const language = useLanguage();
  return (
    <Card title={t("profile.certifications")}>
      {certifications.length === 0 ? <None>{t("profile.noCertifications")}</None> : null}
      {certifications.map(({ id, name, issuer, year }) => {
        const about = given([issuer, year === undefined ? undefined : String(year)]);
        return (
          <LinkRow
            key={id}
            label={name}
            note={about.length === 0 ? undefined : joined(about, language)}
            hint={t("profile.editCertification")}
            onPress={() => opens({ kind: "certification", id })}
          />
        );
      })}
      <AddRow
        label={t("profile.addCertification")}
        onPress={() => opens({ kind: "certification", id: null })}
      />
    </Card>
  );
}
