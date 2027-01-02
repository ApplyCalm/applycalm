// The frame of a step in the guide to Tailscale, and what it waits for.
import { Collapsible } from "@base-ui/react/collapsible";
import { FOCUS, Icon } from "@applycalm/ui";
import { Check, ChevronRight } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Turning } from "../../find/Turning.tsx";
import { count } from "../../format.ts";
import { useLocale } from "../../i18n.ts";
import { GUIDE_STEPS, type GuideNow, type GuideStep } from "./tailscale-steps.ts";

/** Long enough to get Tailscale and sign in, or to fetch the phone. */
const LATE_MS = 60_000;

interface WaitsProps {
  /** Whom the guide waits for. */
  readonly children: string;
  /** What to look at when nothing came for a minute. */
  readonly late?: string;
}

/** Says that the guide still looks, and for whom. */
export function Waits({ children, late }: WaitsProps) {
  const [isLate, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), LATE_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <>
      <div className="flex items-start gap-2 text-ink">
        <span className="mt-0.5 flex">
          <Turning />
        </span>
        <p className="wrap-anywhere">{children}</p>
      </div>
      <p role="status" className="empty:hidden">
        {isLate ? late : null}
      </p>
    </>
  );
}

function Mark({ step, now }: Pick<StepProps, "step" | "now">) {
  const { t } = useTranslation();
  const locale = useLocale();
  const current = now.current === step;
  return (
    <div
      className={`grid size-6 shrink-0 place-items-center rounded-full bg-lit text-small tabular-nums ${current ? "font-medium text-link" : "text-ink-muted"}`}
    >
      {now.done.has(step) ? (
        <>
          <Icon icon={Check} className="text-success" />
          <span className="sr-only">{t("settings.phones.guide.stepDone")}</span>
        </>
      ) : (
        count(GUIDE_STEPS.indexOf(step) + 1, locale)
      )}
    </div>
  );
}

interface StepProps {
  readonly step: GuideStep;
  readonly now: GuideNow;
  readonly title: string;
  readonly children: ReactNode;
}

const HELP =
  "flex flex-col items-start gap-2 text-small text-pretty text-ink-muted [&_p]:max-w-prose";

/** One step: its number, or a tick once it is done, and its name. The one the person is at stands
 * open. Another one opens by a press, as a second phone needs the steps again. */
export function Step({ step, now, title, children }: StepProps) {
  const current = now.current === step;
  return (
    <li
      data-step={step}
      data-done={now.done.has(step) ? "" : undefined}
      aria-current={current ? "step" : undefined}
      className="flex items-start gap-3"
    >
      <Mark step={step} now={now} />
      {current ? (
        <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
          <h3 className="text-body font-medium text-ink">{title}</h3>
          <div className={HELP}>{children}</div>
        </div>
      ) : (
        <Collapsible.Root className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
          <h3 className="text-body text-ink">
            <Collapsible.Trigger
              className={`group flex max-w-full cursor-pointer items-center gap-1 rounded-control text-start ${FOCUS}`}
            >
              {title}
              <Icon
                icon={ChevronRight}
                pointing
                className="text-ink-muted group-data-panel-open:rotate-90 rtl:group-data-panel-open:-rotate-90"
              />
            </Collapsible.Trigger>
          </h3>
          <Collapsible.Panel className={HELP}>{children}</Collapsible.Panel>
        </Collapsible.Root>
      )}
    </li>
  );
}
