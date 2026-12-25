import type { PhoneJob } from "@applycalm/core/phone-link/job";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { offeredIn } from "../../jobs/cv-review.ts";
import { Initial } from "../../parts/Initial.tsx";
import { Marked } from "../../parts/Marked.tsx";
import { Steps } from "../../parts/Steps.tsx";
import { Words } from "../../parts/Words.tsx";
import { useBeside } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import type { Need } from "../need-lines.ts";
import { needMark, needWords } from "../need-words.ts";
import { type Step, stepsOf } from "./steps.ts";
import { waitsNow } from "./waits.ts";

/** What waits has a card of its own right under the head, which says it there. */
const IN_CARD: readonly Need["kind"][] = ["site", "ready", "form", "failed"];

/** What waits, as the list says it, and how many questions or changes there are when a second one
 * lies below the first. */
function headWords(
  t: TFunction,
  { questions, cvChanges }: PhoneJob,
  waits: Need["kind"],
): string | undefined {
  if (waits === "question")
    return questions.length > 1 ? t("job.questions", { number: questions.length }) : undefined;
  if (IN_CARD.includes(waits)) return undefined;
  const changes = cvChanges === null ? 0 : offeredIn(cvChanges).length;
  if (waits === "cvChanges" && changes > 1) return t("job.cv.review", { number: changes });
  return needWords(t, waits);
}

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
  const waits = waitsNow(job);
  const beside = useBeside();
  const words = waits === null ? undefined : headWords(t, job, waits);
  return (
    <View style={{ gap: SPACE.l }}>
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
      <Progress job={job} />
      {waits === null || words === undefined ? null : (
        <Marked {...needMark(waits)} size="body" text={words} state />
      )}
    </View>
  );
}
