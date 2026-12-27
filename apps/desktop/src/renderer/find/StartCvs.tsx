// The CV part of the yes to several jobs: which CV goes with each, and whether the agent adjusts it.
import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { Button, FOCUS, Icon, PAGE_ICON, SearchPicker } from "@applycalm/ui";
import { FileText } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { count, isolated } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { pickerWords } from "../picker-words.ts";
import { PageLink } from "../workspace/PageLink.tsx";
import { addCvFrom } from "./find-route.ts";
import type { JobCv, JobCvs, OfferedCv } from "./start-cvs.ts";

interface RowProps {
  readonly name: string;
  readonly note: string;
  /** What Change changes, read aloud. */
  readonly label: string;
  readonly cv: OfferedCv;
  readonly cvs: readonly OfferedCv[];
  readonly disabled: boolean;
  readonly onPick: (cv: string) => void;
}

function CvLine({ name, note, label, cv, cvs, disabled, onPick }: RowProps) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-3">
      <Icon icon={FileText} className={PAGE_ICON.pink} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-body font-medium wrap-anywhere">{name}</span>
        <span className="text-small wrap-anywhere text-ink-muted">{note}</span>
      </span>
      <SearchPicker
        part="start-cv"
        label={label}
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
            onPick,
          },
        ]}
        words={pickerWords(t)}
        side="bottom"
        align="end"
        popupClass="w-72"
      />
    </div>
  );
}

interface StartCvsProps {
  readonly chosen: JobCvs;
  readonly cvs: readonly OfferedCv[];
  readonly disabled: boolean;
  readonly onPick: (jobs: readonly JobCv[], cv: string) => void;
}

/** One line for all the jobs where one CV fits each best, or a line for each job. */
export function StartCvs({ chosen, cvs, disabled, onPick }: StartCvsProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { rows, together } = chosen;
  const [first] = rows;
  if (first === undefined) return null;
  const many = rows.length;
  const n = count(many, locale);
  const notes =
    many === 2
      ? { best: t("findJobs.start.bestBoth"), goes: t("findJobs.start.goesBoth") }
      : {
          best: t("findJobs.start.best", { count: many, n }),
          goes: t("findJobs.start.goes", { count: many, n }),
        };
  if (together)
    return (
      <CvLine
        name={first.cv.name}
        note={rows.every(({ best }) => best) ? notes.best : notes.goes}
        label={t("findJobs.start.changeAll")}
        cv={first.cv}
        cvs={cvs}
        disabled={disabled}
        onPick={(cv) => onPick(rows, cv)}
      />
    );
  return rows.map((row) => {
    const { job, cv, best } = row;
    const named = isolated(cv.name);
    return (
      <CvLine
        key={job.id}
        name={job.title}
        note={best ? t("findJobs.start.bestOne", { cv: named }) : named}
        label={t("findJobs.start.changeOne", { title: isolated(job.title) })}
        cv={cv}
        cvs={cvs}
        disabled={disabled}
        onPick={(picked) => onPick([row], picked)}
      />
    );
  });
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
