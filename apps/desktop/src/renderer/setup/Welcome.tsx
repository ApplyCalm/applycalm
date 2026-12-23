import { ArrowRight, Bot, Building2, HardDrive, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button, Icon } from "@applycalm/ui";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { TrainingNote } from "../workspace/TrainingNote.tsx";
import { StepActions, StepHeading } from "./Step.tsx";

interface PlaceProps {
  readonly icon: LucideIcon;
  readonly name: string;
  readonly text: string;
  readonly children?: ReactNode;
}

/** One place the person's information goes to, and what goes there. */
function Place({ icon, name, text, children }: PlaceProps) {
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <Icon icon={icon} className="mt-0.5 text-ink-muted" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h4 className="text-body font-medium">{name}</h4>
        <p className="text-small text-ink-muted">{text}</p>
        {children}
      </div>
    </li>
  );
}

/** What ApplyCalm does and what goes where (PRD, Journey A step 1). */
export function Welcome({ onNext }: { readonly onNext: () => void }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const steps = [t("setup.welcome.link"), t("setup.welcome.fill"), t("setup.welcome.submit")];
  return (
    <>
      <StepHeading title={t("setup.welcome.title")}>{t("setup.welcome.intro")}</StepHeading>
      <ol className="flex flex-col gap-2">
        {steps.map((step, index) => (
          <li key={step} className="flex items-baseline gap-3 text-body">
            <span className="w-4 shrink-0 text-small text-ink-muted tabular-nums">
              {count(index + 1, locale)}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
      <section aria-labelledby="setup-data" className="flex flex-col gap-3">
        <h3 id="setup-data" className="text-heading font-medium">
          {t("setup.welcome.data")}
        </h3>
        <ul className="flex flex-col divide-y divide-line rounded-card border border-line bg-raised">
          <Place
            icon={HardDrive}
            name={t("setup.welcome.here")}
            text={t("setup.welcome.hereText")}
          />
          <Place icon={Bot} name={t("setup.welcome.ai")} text={t("setup.welcome.aiText")}>
            <TrainingNote open={() => window.applycalm.openDataControls()} />
          </Place>
          <Place
            icon={Building2}
            name={t("setup.welcome.employer")}
            text={t("setup.welcome.employerText")}
          />
        </ul>
      </section>
      <StepActions>
        <Button kind="main" icon={ArrowRight} pointing onClick={onNext}>
          {t("setup.welcome.next")}
        </Button>
      </StepActions>
    </>
  );
}
