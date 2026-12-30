// What a desktop notification says: what the application waits on, then which one it is.
import type { Attention, AttentionKind } from "@applycalm/core/attention";
import type { TFunction } from "i18next";
import type { Settings } from "../shared/settings.ts";

/** What the words of a wait need beside its kind. */
export type Beside = "otherSite" | "suggestion" | "toSend" | "gone";

/** Those of `waits` that it has. */
export const besideKind = ({ otherSite, suggestion, toSend, gone }: Pick<Attention, Beside>) => ({
  ...(otherSite === true ? { otherSite } : {}),
  // The agent suggests a new application, which is no permission it needs.
  ...(suggestion === true ? { suggestion } : {}),
  ...(toSend === true ? { toSend } : {}),
  ...(gone === undefined ? {} : { gone }),
});

interface Named {
  readonly role: string | null;
  readonly company: string | null;
}

/** An application by its role and its company, or as a new one while it has no role. */
export function aboutWords(t: TFunction, { role, company }: Named): string {
  const named = role?.trim() || t("start.newApplication");
  const at = company?.trim();
  return at ? t("notice.about", { role: named, company: at }) : named;
}

/** The title and the words of a notification about an application that waits on `waits`. */
export function noticeWords(
  t: TFunction,
  { kind, otherSite, suggestion, toSend, gone }: Pick<Attention, "kind" | Beside>,
  named: Named,
) {
  const closed = { refill: t("notice.refill"), site: t("notice.siteAgain") };
  const suggests = toSend === true ? t("notice.message") : t("notice.suggestion");
  const titles: Record<AttentionKind, string> = {
    approval: suggestion === true ? suggests : t("notice.approval"),
    question: t("notice.question"),
    site: otherSite === true ? t("notice.otherSite") : t("notice.site"),
    fit: t("notice.fit"),
    cvChanges: t("notice.cvChanges"),
    helper: t("notice.helper"),
    form: gone === undefined ? t("notice.form") : closed[gone],
    ready: t("notice.ready"),
    agent: t("notice.agent"),
    failed: t("notice.failed"),
    next: t("notice.next"),
  };
  return { title: titles[kind], body: aboutWords(t, named) };
}

/** `many` in the digits the person reads. */
export const inDigits = (
  many: number,
  { language, digits }: Pick<Settings, "language" | "digits">,
) => new Intl.NumberFormat(`${language}-u-nu-${digits ?? "latn"}`).format(many);

/** The title and the words of one notification about `many` applications that wait. */
export const severalWords = (t: TFunction, many: number, settings: Settings) => ({
  title: t("frame.signs.needYou", { count: many, applications: inDigits(many, settings) }),
  body: t("notice.several"),
});

/**
 * The title and the words of a notification about the follow-up reminders of `many` applications.
 * It names none of them, as it may wait on a locked screen for hours.
 */
export function followUpWords(t: TFunction, many: number, settings: Settings) {
  const title = t("notice.followUp");
  if (many === 1) return { title, body: t("notice.followUpOne") };
  return { title, body: t("notice.followUpsMany", { number: inDigits(many, settings) }) };
}
