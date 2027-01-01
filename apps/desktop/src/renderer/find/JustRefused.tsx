// What became of a job the person said no to just now, with the way to take that back at once.
import { Button, Icon, IconButton } from "@applycalm/ui";
import { CircleSlash, type LucideIcon, Undo2, X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { FoundJob } from "../../shared/find-jobs.ts";
import { isolated } from "../format.ts";

export interface UndoActions {
  readonly onUndo: () => void;
  readonly onDismiss: () => void;
}

interface JustDoneProps extends UndoActions {
  readonly part: string;
  readonly icon: LucideIcon;
  /** What Undo takes back, for a screen reader. */
  readonly undoes: string;
  readonly children: ReactNode;
}

/** The line that says what a press on a row did, with its undo. */
export function JustDone({ part, icon, undoes, onUndo, onDismiss, children }: JustDoneProps) {
  const { t } = useTranslation();
  const undo = useRef<HTMLDivElement>(null);
  // The button they pressed is gone, and the keys would start at the top of the page.
  useEffect(() => undo.current?.querySelector("button")?.focus({ preventScroll: true }), []);
  return (
    <div
      role="status"
      data-part={part}
      className="flex shrink-0 items-start gap-3 border-t border-line bg-raised px-4 py-2"
    >
      <Icon icon={icon} className="mt-2 text-ink-muted" />
      {children}
      <div ref={undo} className="flex shrink-0 items-center gap-1">
        <Button size="small" icon={Undo2} pointing aria-label={undoes} onClick={onUndo}>
          {t("findAgain.undo")}
        </Button>
        <IconButton icon={X} name={t("findJobs.here.dismiss")} onClick={onDismiss} />
      </div>
    </div>
  );
}

export function JustRefused({ job, ...actions }: UndoActions & { readonly job: FoundJob }) {
  const { t } = useTranslation();
  const title = isolated(job.title);
  return (
    <JustDone
      part="just-refused"
      icon={CircleSlash}
      undoes={t("findAgain.undoNamed", { title })}
      {...actions}
    >
      <p className="min-w-0 flex-1 py-1.5 text-small wrap-anywhere">
        {t("findAgain.moved", { title })}
      </p>
    </JustDone>
  );
}
