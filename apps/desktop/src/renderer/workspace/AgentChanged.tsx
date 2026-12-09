// The feed's line where another agent takes the application over, drawn as T3 Code's divider for
// a handoff: a hairline each side of the words, in the feed's middle (TimelineSystemDivider.tsx).
import { ArrowRight, ArrowRightLeft } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Icon } from "@applycalm/ui";
import type { FeedItem } from "../preview/model.ts";
import { AgentName, AgentSide } from "./AgentName.tsx";

// A line that wraps leaves each hairline its least width, which still reads as a rule.
const HAIRLINE = "h-px min-w-8 flex-1 bg-line";

/**
 * Another account's line names both agents after "Agent changed". A change inside one account
 * shows what changed and no more, as T3 Code's line for a switch of model or effort does.
 */
export function AgentChanged({ item }: { readonly item: Extract<FeedItem, { kind: "tookOver" }> }) {
  const { t } = useTranslation();
  const { from, to, changed } = item;
  return (
    <div data-part="agent-changed" className="flex min-w-0 items-center gap-2 text-small">
      <span aria-hidden="true" className={HAIRLINE} />
      <p className="flex min-w-0 flex-wrap items-center justify-center gap-x-2 gap-y-1 text-ink-muted">
        {changed === undefined ? (
          <span className="inline-flex items-center gap-2 font-medium text-ink">
            <Icon icon={ArrowRightLeft} pointing className="text-ink-muted" />
            {t("feed.agentChanged")}
          </span>
        ) : (
          <span className="sr-only">{t("feed.agentChanged")}</span>
        )}
        {changed === undefined ? (
          <AgentName agent={from} />
        ) : (
          <AgentSide agent={from} changed={changed} />
        )}
        {/* The arrow keeps to the agent after it, so a line that wraps starts with it. */}
        <span className="flex min-w-0 items-center gap-2">
          <Icon icon={ArrowRight} pointing className="shrink-0" />
          {changed === undefined ? (
            <span className="flex min-w-0 text-ink">
              <AgentName agent={to} />
            </span>
          ) : (
            <span className="flex min-w-0 text-ink">
              <AgentSide agent={to} changed={changed} />
            </span>
          )}
        </span>
      </p>
      <span aria-hidden="true" className={HAIRLINE} />
    </div>
  );
}
