// The CV part of the yes to several jobs: which CV goes with each, and whether the agent adjusts it.
import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { Button, FOCUS, Icon, PAGE_ICON, SearchPicker } from "@applycalm/ui";
import { FileText } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { isolated } from "../format.ts";
import { pickerWords } from "../picker-words.ts";
import { PageLink } from "../workspace/PageLink.tsx";
import { addCvFrom } from "./find-route.ts";
import type { JobCv, OfferedCv } from "./start-cvs.ts";

interface StartCvsProps {
  readonly chosen: readonly JobCv[];
  readonly cvs: readonly OfferedCv[];
  readonly disabled: boolean;
  readonly onPick: (job: string, cv: string) => void;
}

/** One job with its company and the CV that goes with it. */
function JobLine({ row, cvs, disabled, onPick }: Omit<StartCvsProps, "chosen"> & { row: JobCv }) {
  const { t } = useTranslation();
  const { job, cv, best } = row;
  const named = isolated(cv.name);
  return (
    <li className="flex items-center gap-3 px-3 py-2">
      <Icon icon={FileText} className={PAGE_ICON.pink} />
      <span className="flex min-w-0 flex-1 flex-col">
        <bdi className="text-body font-medium wrap-anywhere">{job.title}</bdi>
        <span className="text-small wrap-anywhere text-ink-muted">
          {[
            ...(job.company === "" ? [] : [isolated(job.company)]),
            t("findJobs.start.cv", {
              cv: best ? t("findJobs.start.bestOne", { cv: named }) : named,
            }),
          ].join(" · ")}
        </span>
      </span>
      <SearchPicker
        part="start-cv"
        label={t("findJobs.start.changeOne", { title: isolated(job.title) })}
        triggerClass=""
        render={<Button size="small" />}
        trigger={t("findJobs.start.change")}
        disabled={disabled}
        groups={[
          {
            choices: cvs.map((one) => ({
              value: one.id,
              label: one.name,
              ...(one.title === "" ? {} : { description: one.title }),
            })),
            selected: cv.id,
            onPick: (picked) => onPick(job.id, picked),
          },
        ]}
        words={pickerWords(t)}
        side="bottom"
        align="end"
        popupClass="w-72"
      />
    </li>
  );
}

/** A line for each job, which scroll in a box of their own so what follows stays in view. */
export function StartCvs({ chosen, ...rest }: StartCvsProps) {
  const { t } = useTranslation();
  return (
    <ul
      aria-label={t("findJobs.start.list")}
      className="flex max-h-64 shrink-0 flex-col divide-y divide-line overflow-y-auto rounded-card border border-line"
    >
      {chosen.map((row) => (
        <JobLine key={row.job.id} row={row} {...rest} />
      ))}
    </ul>
  );
}

/** What the person does with no CV yet. Their ticks stay for when they come back. */
export function NoCvYet({ search }: { readonly search: string }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-start gap-2">
      <p className="text-body">{t("findJobs.start.noCv")}</p>
      <PageLink to={addCvFrom(search)} words={t("findJobs.state.addCv")} />
    </div>
  );
}

interface AdjustProps {
  readonly many: number;
  readonly adjust: boolean;
  readonly disabled: boolean;
  readonly onChange: (adjust: boolean) => void;
}

/** Whether the agent proposes changes to the CV for each job. */
export function AdjustChoice({ many, adjust, disabled, onChange }: AdjustProps) {
  const { t } = useTranslation();
  const label = useId();
  const choices = [
    { value: "yes", words: t("findJobs.start.adjust") },
    { value: "no", words: t("findJobs.start.asIs") },
  ] as const;
  return (
    <div className="flex flex-col gap-2 border-b border-line pb-3">
      <h3 id={label} className="text-body font-medium">
        {t("findJobs.start.adjustAsk", { count: many })}
      </h3>
      <RadioGroup<"yes" | "no">
        aria-labelledby={label}
        value={adjust ? "yes" : "no"}
        disabled={disabled}
        onValueChange={(next) => onChange(next === "yes")}
        className="flex flex-col gap-2"
      >
        {choices.map(({ value, words }) => (
          <Radio.Root
            key={value}
            value={value}
            className={`group flex w-fit cursor-pointer items-center gap-2 rounded-chip text-start text-small data-disabled:cursor-default data-disabled:text-ink-muted ${FOCUS}`}
          >
            <span className="grid size-4 shrink-0 place-items-center rounded-full border border-line-strong group-data-checked:border-link">
              <Radio.Indicator className="size-2 rounded-full bg-link" />
            </span>
            {words}
          </Radio.Root>
        ))}
      </RadioGroup>
    </div>
  );
}
