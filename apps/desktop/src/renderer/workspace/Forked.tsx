// Where a fork's feed begins, a quiet line that opens the application it came from, as T3 Code's
// "Forked from" row does (V2LifecycleRow.tsx).
import { GitFork } from "lucide-react";
import { useTranslation } from "react-i18next";
import { FOCUS, Icon } from "@applycalm/ui";
import type { ForkedItem } from "./fork-item.ts";
import { When } from "./When.tsx";

export function Forked({ item }: { readonly item: ForkedItem }) {
  const { t } = useTranslation();
  const { from } = item;
  return (
    <p data-part="forked" className="flex items-baseline gap-2 text-small text-ink-muted">
      <When at={item.at} />
      <Icon icon={GitFork} className="mt-0.5 self-start" />
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
        {from === undefined ? (
          <span>{t("fork.fromDeleted")}</span>
        ) : (
          <>
            <span>{t("fork.from")}</span>
            <a
              href={from.href}
              className={`min-w-0 rounded-control text-ink underline underline-offset-2 wrap-anywhere ${FOCUS}`}
            >
              <bdi>{from.name}</bdi>
            </a>
          </>
        )}
        <span className="basis-full">{t("fork.ownYes")}</span>
      </span>
    </p>
  );
}
