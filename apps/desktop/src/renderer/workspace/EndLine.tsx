// The parts every end of a run is drawn from (RunNotes.tsx, LimitEnded.tsx).
import type { LucideIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { isCliModelId } from "../../shared/settings.ts";
import { ContentText, Icon } from "@applycalm/ui";
import { useRunActions } from "./run-actions.ts";
import { When } from "./When.tsx";

interface EndLineProps {
  readonly at: Date;
  readonly icon: LucideIcon;
  /** The icon points along the line, so it is mirrored in Arabic. */
  readonly pointing?: boolean;
  /** The person's own end, or one that needs nothing of them, takes a quiet mark. */
  readonly quiet?: boolean;
  readonly words: string;
}

/** When the run ended, and why. */
export function EndLine({ at, icon, pointing = false, quiet = false, words }: EndLineProps) {
  return (
    <p className="flex items-baseline gap-2 text-small">
      <When at={at} />
      <Icon
        icon={icon}
        pointing={pointing}
        className={`mt-0.5 self-start ${quiet ? "text-ink-muted" : "text-attention"}`}
      />
      <span>{words}</span>
    </p>
  );
}

/** What the agent said as its run ended, as text and never as a link. */
export function Said({ by, said }: { readonly by: string; readonly said: string }) {
  return (
    <div className="border-s-2 border-line-strong ps-3 text-small">
      <p className="text-ink-muted">{by}</p>
      <ContentText className="wrap-anywhere whitespace-pre-wrap">{said}</ContentText>
    </div>
  );
}

/** The model a search goes to again, where the person has not seen its provider's name. */
export function SearchedWith() {
  const { t } = useTranslation();
  const model = useRunActions()?.searchModel;
  if (!model || isCliModelId(model)) return null;
  return (
    <p className="text-small text-ink-muted wrap-anywhere">{t("run.searchRetry", { model })}</p>
  );
}
