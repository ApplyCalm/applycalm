// Under a run that reached the usage limit: when the limit resets, and the ways to wait for it, as
// T3 Code's "Usage limit reached" banner has them over its composer.
import { CalendarClock, Clock } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import { clock, dayAndClock } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { providerName } from "../settings/providers/provider-words.ts";
import type { LimitEnd } from "./limit-end.ts";
import { type RunActions, useRunActions } from "./run-actions.ts";

type Reset = NonNullable<LimitEnd["now"]>;

interface LimitResetProps {
  readonly limit: LimitEnd;
  /** The time it is now. */
  readonly at: Date;
  /** No turn is due here, so the end only says when the limit resets. */
  readonly off: boolean;
  /** The way to another agent. */
  readonly children: ReactNode;
}

/** When the limit resets, or that the application goes on by itself then. */
function useResetWords({ ran, now }: LimitEnd, at: Date): string | undefined {
  const { t } = useTranslation();
  const locale = useLocale();
  if (now === undefined) return undefined;
  const { resetsAt, waitsFor } = now;
  const next = waitsFor ?? resetsAt;
  if (next === undefined) return t("limits.resetUnknown", { name: providerName(t, ran) });
  if (next <= at) return waitsFor ? t("limits.goesOnSoon") : t("limits.hasReset");
  if (next.toDateString() === at.toDateString()) {
    const time = clock(next, locale);
    return waitsFor ? t("limits.goesOnAt", { time }) : t("limits.resetsAt", { time });
  }
  const time = dayAndClock(next, locale);
  return waitsFor ? t("limits.goesOnOn", { time }) : t("limits.resetsOn", { time });
}

/** The person's yes to go on by itself, their way to call it off, and Snooze until then. */
function Waiting(props: { readonly now: Reset; readonly at: Date; readonly does: Limits }) {
  const { now, at, does } = props;
  const { t } = useTranslation();
  const [refused, setRefused] = useState(false);
  const { resetsAt } = now;
  const wait = async () => setRefused(!(await does.wait()));
  if (now.waitsFor)
    return (
      <Button size="small" onClick={() => void does.callOff()}>
        {t("limits.callOff")}
      </Button>
    );
  if (resetsAt === undefined || resetsAt <= at) return null;
  return (
    <>
      {refused ? (
        <p role="alert" className="basis-full text-small text-danger">
          {t("limits.notWaiting")}
        </p>
      ) : null}
      {now.canWait ? (
        <Button size="small" icon={CalendarClock} onClick={() => void wait()}>
          {t("limits.wait")}
        </Button>
      ) : null}
      <Button size="small" icon={Clock} onClick={() => void does.snooze(resetsAt)}>
        {t("limits.snooze")}
      </Button>
    </>
  );
}

type Limits = NonNullable<RunActions["limits"]>;

export function LimitReset({ limit, at, off, children }: LimitResetProps) {
  const words = useResetWords(limit, at);
  const does = useRunActions()?.limits;
  const { now } = limit;
  return (
    <>
      {words === undefined ? null : (
        <p role="status" className="text-small" data-part="limit-reset">
          {words}
        </p>
      )}
      {off ? null : (
        <div className="flex flex-wrap items-center gap-2">
          {now === undefined || does === undefined ? null : (
            <Waiting now={now} at={at} does={does} />
          )}
          {children}
        </div>
      )}
    </>
  );
}
