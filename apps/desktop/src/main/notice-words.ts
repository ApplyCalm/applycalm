// What a desktop notification says: what the application waits on, then which one it is.
import type { AttentionKind } from "@applycalm/core/attention";
import type { TFunction } from "i18next";

interface Named {
  readonly role: string | null;
  readonly company: string | null;
}

/** The title and the words of a notification about an application that waits on `kind`. */
export function noticeWords(t: TFunction, kind: AttentionKind, { role, company }: Named) {
  const titles: Record<AttentionKind, string> = {
    question: t("notice.question"),
    site: t("notice.site"),
    fit: t("notice.fit"),
    cvChanges: t("notice.cvChanges"),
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
