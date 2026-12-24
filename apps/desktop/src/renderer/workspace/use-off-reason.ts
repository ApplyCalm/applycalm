import { PICTURES_BYTES_MAX, PICTURES_MAX } from "@applycalm/core/picture-kind";
import { useTranslation } from "react-i18next";
import { count, megabytes } from "../format.ts";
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
  if (why === "askFiles") return t("composer.off.askFiles");
  if (why === "askFields") return t("composer.off.askFields");
  if (why === "askMentions") return t("composer.off.askMentions");
  if (why === "reading") return t("composer.off.reading");
  if (why === "interrupted") return t("composer.off.interrupted");
  if (why === "locked") return t("composer.off.locked");
  if (why === "room")
    return t("composer.off.room", {
      max: count(PICTURES_MAX, locale),
      size: megabytes(PICTURES_BYTES_MAX / 1024 / 1024, locale),
    });
  if (why === "long" && max !== undefined)
    return t("composer.off.long", { max: count(max, locale) });
  if (why === "wrong") return t("composer.placeholderFields");
  return why === "words" ? t("composer.placeholderPictures") : undefined;
}
