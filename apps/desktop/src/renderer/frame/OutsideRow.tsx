// A job an agent outside ApplyCalm suggests, in the sidebar, where the person sees it on every page
// (ARCHITECTURE §3.7). It leads to the card, which asks.
import { CutText, FOCUS, Icon } from "@applycalm/ui";
import { FilePlus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { plainName } from "../workspace/approval-text.ts";
import { useFrameData } from "./frame-data.ts";

interface OutsideRowProps {
  /** The page with its card is the one on show. */
  readonly here: boolean;
  readonly onPick: (() => void) | undefined;
}

export function OutsideRow({ here, onPick }: OutsideRowProps) {
  const { t } = useTranslation();
  const { base, outside } = useFrameData();
  const job = outside?.job;
  // The region stays, so a screen reader hears the job as it comes.
  return (
    <div role="status" className="shrink-0">
      {job === undefined ? null : (
        <section data-part="outside-job" aria-label={t("outsideJob.title")} className="px-2 py-1">
          <p className="flex h-8 items-center px-2 text-small font-medium text-ink-muted">
            {t("outsideJob.title")}
          </p>
          <a
            href={`${base}workspace/new`}
            aria-current={here ? "page" : undefined}
            onClick={onPick}
            className={`flex min-h-11 items-start gap-2 rounded-control px-2 py-1.5 text-small hover:bg-lit aria-[current=page]:bg-lit ${FOCUS}`}
          >
            <Icon icon={FilePlus} className="mt-0.5 text-attention" />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <CutText text={plainName(job.role)} className="font-medium text-ink" />
              <CutText text={plainName(job.company)} className="text-ink-muted" />
              <span className="text-ink-muted">{t("outsideJob.from")}</span>
            </span>
          </a>
        </section>
      )}
    </div>
  );
}
