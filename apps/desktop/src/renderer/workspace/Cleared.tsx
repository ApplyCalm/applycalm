// Where the person's /clear stands in the feed, a quiet line in the columns of the steps around it,
// as T3 Code's FreshSessionRow is a divider among its own.
import { Eraser } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Icon } from "@applycalm/ui";
import type { FeedItem } from "../preview/model.ts";
import { When } from "./When.tsx";

export function Cleared({ item }: { readonly item: Extract<FeedItem, { kind: "cleared" }> }) {
  const { t } = useTranslation();
  return (
    <p data-part="cleared" className="flex items-baseline gap-2 text-small text-ink-muted">
      <When at={item.at} />
      <Icon icon={Eraser} className="mt-0.5 self-start" />
      {item.wantsWords ? (
        <span className="text-ink">{t("feed.clearedSearch")}</span>
      ) : (
        <span>{t("feed.cleared")}</span>
      )}
    </p>
  );
}
