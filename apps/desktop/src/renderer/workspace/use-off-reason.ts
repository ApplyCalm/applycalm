import { useTranslation } from "react-i18next";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import type { OffReason } from "./composer-send.ts";

/** Why the send button is off, in the person's words. Each reason has a key of its own. */
export function useOffReason(
  why: OffReason | undefined,
  max: number | undefined,
): string | undefined {
  const { t } = useTranslation();
  const locale = useLocale();
  if (why === "loading") return t("composer.off.loading");
  if (why === "unavailable") return t("composer.off.unavailable");
  if (why === "sending") return t("composer.sending");
  if (why === "reading") return t("composer.off.reading");
  if (why === "interrupted") return t("composer.off.interrupted");
  if (why === "locked") return t("composer.off.locked");
  if (why === "long" && max !== undefined)
    return t("composer.off.long", { max: count(max, locale) });
  return why === "words" ? t("composer.placeholderPictures") : undefined;
}
