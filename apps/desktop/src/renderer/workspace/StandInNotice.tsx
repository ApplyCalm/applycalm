// Over the message box of a new application: its agent is at the usage limit, the fallback agent
// starts it, and who gets the details then. T3 Code's banner over its composer says the first two.
import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button, Icon } from "@applycalm/ui";
import type { StandIn } from "../../shared/limits.ts";
import { useLocale } from "../i18n.ts";
import { agentName } from "../settings/providers/provider-words.ts";
import { whenWords } from "../when-words.ts";
import { COMPOSER_FIELD } from "./composer-send.ts";

/** The words of the notice, which describe the message box too. */
export const STAND_IN_WORDS = "stand-in-words";

interface StandInNoticeProps {
  readonly standIn: StandIn;
  readonly now: Date;
  /** Starts with the agent at its limit after all. */
  readonly onRefuse: () => void;
  /** Who gets what the fallback agent sends. */
  readonly children: ReactNode;
}

export function StandInNotice({ standIn, now, onRefuse, children }: StandInNoticeProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { agent, fallback, resetsAt } = standIn;
  const name = agentName(t, agent);
  const { when, point } = whenWords(t, new Date(resetsAt), now, locale);
  const press = () => {
    onRefuse();
    // The notice goes with its button, and the person writes next.
    document.getElementById(COMPOSER_FIELD)?.focus();
  };
  return (
    <div
      data-part="stand-in"
      className="mx-4 mb-2 flex items-start gap-2 rounded-control border border-line-strong px-3 py-2 text-small text-ink-muted"
    >
      <span className="flex h-[1lh] shrink-0 items-center">
        <Icon icon={CircleAlert} className="text-attention" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
        <div id={STAND_IN_WORDS} className="flex flex-col gap-2">
          <p role="status" className="wrap-anywhere text-ink">
            {t("limits.standIn", { name, when, fallback: agentName(t, fallback) })}
          </p>
          {children}
        </div>
        <p className="wrap-anywhere">{t("limits.anywayWaits", { name, point })}</p>
        <Button size="small" onClick={press}>
          {t("limits.anyway", { name })}
        </Button>
      </div>
    </div>
  );
}
