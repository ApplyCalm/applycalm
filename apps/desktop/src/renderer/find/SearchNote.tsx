// Under the box of Find jobs: who gets what the person looks for once they press its arrow, or that
// the AI they chose can't search the web.
import { Icon } from "@applycalm/ui";
import { CircleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Settings } from "../../shared/settings.ts";
import { searchesWeb } from "./can-search.ts";
import { recipientOf } from "./recipient.ts";

export function SearchNote({ settings }: { readonly settings: Settings }) {
  const { t } = useTranslation();
  const { name, vendor, byAccount } = recipientOf(t, settings);
  if (!searchesWeb(settings))
    return (
      <p className="flex items-start gap-2 text-small">
        <Icon icon={CircleAlert} className="mt-0.5 text-attention" />
        {t("findPages.note.cannot", { name })}
      </p>
    );
  const unnamed = byAccount
    ? t("findPages.note.codex", { name })
    : t("findPages.note.settings", { name });
  return (
    <p className="text-small text-ink-muted">
      {vendor === undefined ? unnamed : t("findPages.note.vendor", { vendor, name })}
      {settings.openCode === undefined ? null : <> {t("findPages.note.tinyFish")}</>}
    </p>
  );
}
