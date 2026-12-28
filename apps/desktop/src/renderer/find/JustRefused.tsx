// What became of a job the person said no to just now, with the way to take that back at once.
import { Button, Icon, IconButton } from "@applycalm/ui";
import { CircleSlash, Undo2, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { FoundJob } from "../../shared/find-jobs.ts";
import { isolated } from "../format.ts";

interface JustRefusedProps {
  readonly job: FoundJob;
  readonly onUndo: () => void;
  readonly onDismiss: () => void;
}

export function JustRefused({ job, onUndo, onDismiss }: JustRefusedProps) {
  const { t } = useTranslation();
  const undo = useRef<HTMLDivElement>(null);
  // The button they pressed went with its row, and the keys would start at the top of the page.
  useEffect(() => undo.current?.querySelector("button")?.focus({ preventScroll: true }), []);
  const title = isolated(job.title);
  return (
    <div
      role="status"
      data-part="just-refused"
      className="flex shrink-0 items-start gap-3 border-t border-line bg-raised px-4 py-2"
    >
      <Icon icon={CircleSlash} className="mt-2 text-ink-muted" />
      <p className="min-w-0 flex-1 py-1.5 text-small wrap-anywhere">
        {t("findAgain.moved", { title })}
      </p>
      <div ref={undo} className="flex shrink-0 items-center gap-1">
        <Button
          size="small"
          icon={Undo2}
          pointing
          aria-label={t("findAgain.undoNamed", { title })}
          onClick={onUndo}
        >
          {t("findAgain.undo")}
        </Button>
        <IconButton icon={X} name={t("findJobs.here.dismiss")} onClick={onDismiss} />
      </div>
    </div>
  );
}
