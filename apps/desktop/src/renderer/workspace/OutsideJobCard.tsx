// The card of a job an agent outside ApplyCalm suggests, on the page of a new application
// (ARCHITECTURE §3.7). It is the card a turn's own suggestion gets, and says who asks.
import { FOCUS } from "@applycalm/ui";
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

/** What became of the job the person answered last, with the way to it once it is added. */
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
      <p
        ref={line}
        tabIndex={-1}
        className="flex flex-wrap gap-x-1 text-body text-pretty outline-none"
      >
        <span>{t("outsideJob.added")}</span>
        <a
          href={`#workspace/${how.added}`}
          className={`rounded-control min-w-0 text-accent wrap-anywhere underline underline-offset-2 ${FOCUS}`}
        >
          {name}
        </a>
      </p>
    );
  const says = {
    refused: t("outsideJob.refused", { name }),
    failed: t("outsideJob.failed", { name }),
    gone: t("outsideJob.gone", { name }),
  };
  return (
    <p
      ref={line}
      tabIndex={-1}
      className={`text-body text-pretty wrap-anywhere outline-none ${how.ended === "failed" ? "text-danger" : ""}`}
    >
      {says[how.ended]}
    </p>
  );
}

export function OutsideJobCard() {
  const { t } = useTranslation();
  const { outside } = useFrameData();
  const [over, setOver] = useState<Over>();
  const line = useRef<HTMLParagraphElement>(null);
  // The button the person pressed goes with its card, so the keyboard goes on from what it did.
  useLayoutEffect(() => {
    if (over !== undefined && document.activeElement === document.body) line.current?.focus();
  }, [over]);
  const job = outside?.job;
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
      <div role="status">{over === undefined ? null : <OverLine over={over} line={line} />}</div>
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
