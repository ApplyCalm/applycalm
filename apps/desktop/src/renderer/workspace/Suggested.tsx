// How an application starts that the agent of another one suggested and the person added
// (ARCHITECTURE §3.6). None of it is a message of the person's.
import { Icon } from "@applycalm/ui";
import { FilePlus } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { FeedItem } from "../preview/model.ts";
import { When } from "./When.tsx";

export function Suggested({ item }: { readonly item: Extract<FeedItem, { kind: "suggested" }> }) {
  const { t } = useTranslation();
  return (
    <div data-part="suggested" className="flex items-baseline gap-2 text-small">
      <When at={item.at} />
      <Icon icon={FilePlus} className="mt-0.5 self-start text-ink-muted" />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-pretty">{t("feed.suggested")}</p>
        {item.link === undefined ? null : (
          <bdi dir="ltr" className="self-start wrap-anywhere text-ink-muted">
            {item.link}
          </bdi>
        )}
      </div>
    </div>
  );
}
