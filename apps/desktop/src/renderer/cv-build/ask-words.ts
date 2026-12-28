import { useTranslation } from "react-i18next";
import type { BuildAsk } from "../../shared/cv-build.ts";

/** A question as the person reads it, and why it is asked: ApplyCalm's own words or the agent's. */
export function useAskWords(): (ask: BuildAsk) => {
  readonly question: string;
  readonly why: string;
} {
  const { t } = useTranslation();
  return ({ about, question = "", why = "" }) => {
    const own = {
      contact: { question: t("cvBuild.asks.contact"), why: t("cvBuild.asks.contactWhy") },
      reach: { question: t("cvBuild.asks.contactMore"), why: t("cvBuild.asks.contactMoreWhy") },
      work: { question: t("cvBuild.asks.work"), why: t("cvBuild.asks.workWhy") },
      study: { question: t("cvBuild.asks.study"), why: t("cvBuild.asks.studyWhy") },
      skills: { question: t("cvBuild.asks.skills"), why: t("cvBuild.asks.skillsWhy") },
      gap: { question, why },
    };
    return own[about];
  };
}
