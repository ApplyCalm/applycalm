// Over the message box of an application that waits its turn: what it waits for, as T3 Code's queue
// stands over its composer, with the ways to start it now and to take it out.
import { Clock, Play, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button, Icon, IconButton } from "@applycalm/ui";
import { useFrameData } from "../frame/frame-data.ts";
import { lineRows } from "../frame/line-rows.ts";
import { useLineJobs, useLineWords } from "../frame/line-words.ts";

export function WaitingNotice({ application }: { readonly application: string }) {
  const { t } = useTranslation();
  const { line } = useFrameData();
  const known = useLineJobs();
  const { reason, startHint } = useLineWords();
  const row = line && lineRows(line, known).find(({ id }) => id === application);
  if (row === undefined) return null;
  return (
    <div
      data-part="waits-in-line"
      className="mx-4 mb-2 flex flex-wrap items-start gap-x-2 gap-y-1 rounded-control border border-dashed border-line-strong py-1 ps-3 pe-1 text-small text-ink-muted"
    >
      {/* Words of two lines leave the buttons level with the first. */}
      <span className="flex h-8 items-center">
        <Icon icon={Clock} />
      </span>
      <span role="status" className="min-w-0 flex-1 py-1.5 leading-5 text-ink">
        {reason(row)}
      </span>
      <Button
        size="small"
        kind="plain"
        icon={Play}
        title={startHint(row.room)}
        disabled={!row.room}
        className="disabled:text-line-strong disabled:hover:bg-transparent"
        onClick={() => void window.applycalm.startWaiting(application)}
      >
        {t("line.start")}
      </Button>
      <IconButton
        icon={X}
        name={t("line.remove")}
        onClick={() => void window.applycalm.leaveLine(application)}
      />
      {row.room ? null : <p className="basis-full pb-1">{t("line.noRoom")}</p>}
    </div>
  );
}
