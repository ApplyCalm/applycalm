// The card of a job an agent outside ApplyCalm suggests, on the page of a new application
// (ARCHITECTURE §3.7). It is the card a turn's own suggestion gets, and says who asks.
import { FOCUS, Icon } from "@applycalm/ui";
import { Check, TriangleAlert, X } from "lucide-react";
import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { OutsideAnswered, OutsideJob } from "../../shared/outside-agents.ts";
import { useFrameData } from "../frame/frame-data.ts";
import { WaitingCard } from "./ApprovalCard.tsx";
import { applicationName } from "./looked-words.ts";
import { WaitingNow } from "./use-approval-answer.ts";

interface Over {
  readonly job: OutsideJob;
  readonly how: OutsideAnswered;
}

const LINE = "flex items-baseline gap-2 text-small outline-none";
const ICON = "mt-0.5 self-start";

/** What became of the job the person answered last, as the feed's line of a request that is over. */
function OverLine({
  over: { job, how },
  line,
}: {
  readonly over: Over;
  readonly line: RefObject<HTMLParagraphElement | null>;
}) {
  const { t } = useTranslation();
  const name = applicationName(t, job);
  if ("added" in how)
    return (
      <p ref={line} tabIndex={-1} className={LINE}>
        <Icon icon={Check} className={`${ICON} text-success`} />
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <span>{t("outsideJob.added")}</span>
          <a
            href={`#workspace/${how.added}`}
            className={`rounded-control min-w-0 text-accent wrap-anywhere underline underline-offset-2 ${FOCUS}`}
          >
            {name}
          </a>
        </span>
      </p>
    );
  const says = {
    refused: t("outsideJob.refused", { name }),
    refusedNotSaved: t("outsideJob.refusedNotSaved", { name }),
    failed: t("outsideJob.failed", { name }),
    gone: t("outsideJob.gone", { name }),
  };
  const failed = how.ended === "failed";
  return (
    <p ref={line} tabIndex={-1} className={`${LINE} ${failed ? "text-danger" : ""}`}>
      <Icon
        icon={failed ? TriangleAlert : X}
        className={`${ICON} ${failed ? "" : "text-ink-muted"}`}
      />
      <span className="min-w-0 text-pretty wrap-anywhere">{says[how.ended]}</span>
    </p>
  );
}

export function OutsideJobCard() {
  const { t } = useTranslation();
  const { outside } = useFrameData();
  const [over, setOver] = useState<Over>();
  const line = useRef<HTMLParagraphElement>(null);
  const job = outside?.job;
  // The next card takes the line's place for good.
  if (job !== undefined && over !== undefined && job.card !== over.job.card) setOver(undefined);
  const shown = job === undefined ? over : undefined;
  // The button the person pressed goes with its card, so the keyboard goes on from what it did.
  useLayoutEffect(() => {
    if (shown !== undefined && document.activeElement === document.body) line.current?.focus();
  }, [shown]);
  const send = async (allowed: boolean) => {
    if (job === undefined || outside?.answer === undefined) return;
    setOver({ job, how: await outside.answer({ card: job.card, allowed }) });
  };
  if (outside === undefined) return null;
  const waiting = job && {
    run: job.card,
    number: 1,
    ask: { kind: "application" as const, ...job },
  };
  return (
    <>
      <div role="status">{shown === undefined ? null : <OverLine over={shown} line={line} />}</div>
      {waiting === undefined ? null : (
        <WaitingNow value={`outside:${waiting.run}`}>
          <WaitingCard
            key={waiting.run}
            waiting={waiting}
            outside={{ title: t("outsideJob.asks"), send: ({ allowed }) => send(allowed) }}
          />
        </WaitingNow>
      )}
    </>
  );
}
