// Where the person's /clear or "Edit from here" stands in the feed, a quiet line in the columns of the steps around it,
// as T3 Code's FreshSessionRow is a divider among its own.
import { Eraser, Pencil } from "lucide-react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Icon } from "@applycalm/ui";
import type { FeedItem } from "../preview/model.ts";
import { When } from "./When.tsx";

type Line = Extract<FeedItem, { kind: "cleared" }>;

/** What the line says, and a screen reader hears as it comes. */
export function clearedWords(t: TFunction, { rewind, wantsWords }: Line): string {
  if (rewind === undefined) return wantsWords ? t("feed.clearedSearch") : t("feed.cleared");
  return wantsWords ? t("feed.editedFromSearch") : t("feed.editedFrom");
}

export function Cleared({ item }: { readonly item: Line }) {
  const { t } = useTranslation();
  return (
    <p data-part="cleared" className="flex items-baseline gap-2 text-small text-ink-muted">
      <When at={item.at} />
      <Icon icon={item.rewind === undefined ? Eraser : Pencil} className="mt-0.5 self-start" />
      <span className={item.wantsWords ? "text-ink" : ""}>{clearedWords(t, item)}</span>
    </p>
  );
}
