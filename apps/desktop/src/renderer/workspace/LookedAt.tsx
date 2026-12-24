// The agent looked at the person's other applications, each by its company and role, as they switched
// on in Settings (ARCHITECTURE §3.6).
import { Icon } from "@applycalm/ui";
import { Files } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { LookedApplication } from "../../shared/looked-at.ts";
import { count, isolated } from "../format.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import type { FeedItem } from "../preview/model.ts";
import { When } from "./When.tsx";

/** The names of `applications`, in the order the agent got them. */
function Names({ applications }: { readonly applications: readonly LookedApplication[] }) {
  const { t } = useTranslation();
  const language = useLanguage();
  const names = applications.map(({ company, role }) => {
    if (company === null) return role === null ? t("feed.lookedNoName") : isolated(role);
    if (role === null) return isolated(company);
    return t("feed.lookedName", { role: isolated(role), company: isolated(company) });
  });
  return new Intl.ListFormat(language).format(names);
}

export function LookedAt({ item }: { readonly item: Extract<FeedItem, { kind: "lookedAt" }> }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { read, found, gone, asksSteps } = item;
  const nothing = read.length === 0 && found.length === 0 && gone.length === 0;
  return (
    <div className="flex items-baseline gap-2 text-small">
      <When at={item.at} />
      <Icon icon={Files} className="mt-0.5 self-start text-ink-muted" />
      <div className="flex min-w-0 flex-col gap-1 wrap-anywhere">
        <p>{nothing ? t("feed.lookedNone") : t("feed.looked")}</p>
        {read.length === 0 ? null : (
          <p>
            <span className="me-1 text-ink-muted">{t("feed.lookedRead")}</span>
            <Names applications={read} />
          </p>
        )}
        {found.length === 0 ? null : (
          <p>
            <span className="me-1 text-ink-muted">{t("feed.lookedFound")}</span>
            <Names applications={found} />
          </p>
        )}
        {gone.length === 0 ? null : (
          <p className="text-ink-muted">
            {t("feed.lookedGone", { number: count(gone.length, locale) })}
          </p>
        )}
        {asksSteps ? <p className="text-ink-muted">{t("feed.lookedAsks")}</p> : null}
      </div>
    </div>
  );
}
