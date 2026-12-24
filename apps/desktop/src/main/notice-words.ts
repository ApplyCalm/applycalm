// What a desktop notification says: what the application waits on, then which one it is.
import type { Attention, AttentionKind } from "@applycalm/core/attention";
import type { TFunction } from "i18next";
import type { Settings } from "../shared/settings.ts";

interface Named {
  readonly role: string | null;
  readonly company: string | null;
}

/** The title and the words of a notification about an application that waits on `waits`. */
export function noticeWords(
  t: TFunction,
  { kind, otherSite }: Pick<Attention, "kind" | "otherSite">,
  { role, company }: Named,
) {
  const titles: Record<AttentionKind, string> = {
    approval: t("notice.approval"),
    question: t("notice.question"),
    site: otherSite === true ? t("notice.otherSite") : t("notice.site"),
    fit: t("notice.fit"),
    cvChanges: t("notice.cvChanges"),
    helper: t("notice.helper"),
    form: t("notice.form"),
    ready: t("notice.ready"),
    agent: t("notice.agent"),
    failed: t("notice.failed"),
  };
  const named = role?.trim() || t("start.newApplication");
  const at = company?.trim();
  return {
    title: titles[kind],
    body: at ? t("notice.about", { role: named, company: at }) : named,
  };
}

/**
 * The title and the words of a notification about the follow-up reminders of `many` applications.
 * It names none of them, as it may wait on a locked screen for hours.
 */
export function followUpWords(t: TFunction, many: number, { language, digits }: Settings) {
  const title = t("notice.followUp");
  if (many === 1) return { title, body: t("notice.followUpOne") };
  const number = new Intl.NumberFormat(`${language}-u-nu-${digits ?? "latn"}`).format(many);
  return { title, body: t("notice.followUpsMany", { number }) };
}
