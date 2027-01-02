// The frame of a step in the guide to Tailscale, its button and what it waits for.
import { Collapsible } from "@base-ui/react/collapsible";
import { Button, FOCUS, Icon } from "@applycalm/ui";
import { Check, ChevronRight } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Turning } from "../../find/Turning.tsx";
import { count } from "../../format.ts";
import { useLocale } from "../../i18n.ts";
import { GUIDE_STEPS, type GuideNow, type GuideStep } from "./tailscale-steps.ts";

/** Long enough to get Tailscale and sign in, or to fetch the phone. */
const LATE_MS = 60_000;

/** Whether a minute went by since the last new one of `lines` came. A phone that drops and comes
 * back brings the same line, and does not start the minute again. */
function useLate(lines: readonly string[]): boolean {
  const [seen, setSeen] = useState(lines);
  const [isLate, setLate] = useState(false);
  const fresh = lines.filter((line) => !seen.includes(line));
  if (fresh.length > 0) {
    setSeen([...seen, ...fresh]);
    setLate(false);
  }
  useEffect(() => {
    if (seen.length === 0) return undefined;
    const timer = setTimeout(() => setLate(true), LATE_MS);
    return () => clearTimeout(timer);
  }, [seen]);
  return lines.length > 0 && isLate;
}

interface WaitsProps {
  /** What the guide waits for, a line each, or none when nothing can come. */
  readonly lines: readonly string[];
  /** What to look at when nothing came for a minute. */
  readonly late?: string;
}

/** Says that the guide still looks, and for what. */
export function Waits({ lines, late }: WaitsProps) {
  const isLate = useLate(lines);
  return (
    <>
      <div role="status" className="flex flex-col gap-2 empty:hidden">
        {lines.map((line) => (
          <div key={line} className="flex items-start gap-2 text-ink">
            <span className="mt-0.5 flex">
              <Turning />
            </span>
            <p className="wrap-anywhere">{line}</p>
          </div>
        ))}
      </div>
      <p role="status" className="empty:hidden">
        {isLate ? late : null}
      </p>
    </>
  );
}

/** How a step's button looks: filled in the step the person is at, unless another one is there. */
export const buttonLook = (main: boolean) =>
  main ? ({ kind: "main", size: "usual" } as const) : ({ kind: "quiet", size: "small" } as const);

interface StepButtonProps {
  readonly main: boolean;
  readonly action: () => Promise<void>;
  readonly children: string;
}

/** A button of a step, with the word under it when its press did not work. */
export function StepButton({ main, action, children }: StepButtonProps) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const press = () => {
    setFailed(false);
    action().catch(() => setFailed(true));
  };
  return (
    <>
      <Button {...buttonLook(main)} onClick={press}>
        {children}
      </Button>
      {failed ? (
        <p role="alert" className="text-small text-danger">
          {t("settings.phones.failed")}
        </p>
      ) : null}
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
