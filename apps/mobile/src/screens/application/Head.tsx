import type { PhoneJob } from "@applycalm/core/phone-link/job";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { offeredIn } from "@applycalm/core/phone-side/cv-review";
import { Initial } from "../../parts/Initial.tsx";
import { type Mark, Marked } from "../../parts/Marked.tsx";
import { Outside } from "../../parts/Outside.tsx";
import { Steps } from "../../parts/Steps.tsx";
import { Words } from "../../parts/Words.tsx";
import { useBeside } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { needMark, needWords } from "../need-words.ts";
import { headLine } from "@applycalm/core/phone-side/head-line";
import { type Step, stepsOf } from "@applycalm/core/phone-side/steps";

type Line = NonNullable<ReturnType<typeof headLine>>;

/** What the line under the head says, as the list says it, and how many of it there are. */
function lineWords(t: TFunction, job: PhoneJob, line: Line): string {
  if (line === "questions") return t("job.questions", { number: job.questions.length });
  if (line !== "changes") return needWords(t, line);
  const { cvChanges } = job;
  return t("job.cv.review", { number: cvChanges === null ? 0 : offeredIn(cvChanges).length });
}

const markOf = (line: Line): Mark =>
  needMark(line === "questions" ? "question" : line === "changes" ? "cvChanges" : line);

const stepNames = (t: TFunction): Readonly<Record<Step, string>> => ({
  site: t("job.steps.site"),
  cv: t("job.steps.cv"),
  form: t("job.steps.form"),
  submit: t("job.steps.submit"),
});

/** How far the application is, where the computer tells it. */
function Progress({ job }: { readonly job: PhoneJob }) {
  const { t } = useTranslation();
  const steps = stepsOf(job);
  if (steps === undefined) return null;
  const names = stepNames(t);
  const at = steps.findIndex(({ state }) => state === "now");
  const now = steps[at];
  const label =
    now === undefined
      ? ""
      : t("job.steps.at", { at: at + 1, of: steps.length, step: names[now.step] });
  return (
    <Steps label={label} steps={steps.map(({ step, state }) => ({ name: names[step], state }))} />
  );
}

/** The company, the role, how far the application is and what it waits for. */
export function Head({ job }: { readonly job: PhoneJob }) {
  const { t } = useTranslation();
  const { company, role } = job;
  const line = headLine(job);
  const beside = useBeside();
  return (
    <View style={{ gap: SPACE.l }}>
      <Outside>
        <View
          style={{
            flexDirection: beside,
            alignItems: beside === "row" ? "center" : "flex-start",
            gap: SPACE.l,
          }}
        >
          <Initial company={company} large />
          <View style={{ flexGrow: beside === "row" ? 1 : 0, flexShrink: 1 }}>
            <Words size="title" weight="bold" heading>
              {company ?? role ?? t("needs.newApplication")}
            </Words>
            {role === null || company === null ? null : <Words tone="inkMuted">{role}</Words>}
          </View>
        </View>
      </Outside>
      <Progress job={job} />
      {line === undefined ? null : (
        <Outside>
          <Marked {...markOf(line)} text={lineWords(t, job, line)} state />
        </Outside>
      )}
    </View>
  );
}
