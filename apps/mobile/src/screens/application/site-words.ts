// The words of a site card, as the desktop's card has them for the same site.
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import type { TFunction } from "i18next";

export type Site = NonNullable<PhoneJob["site"]>;

interface SiteWords {
  readonly question: string;
  readonly confirm: string;
  readonly reject: string;
}

export function siteWords(t: TFunction, { board, framed, portal }: Site): SiteWords {
  if (portal === true)
    return {
      question: t("site.portalQuestion"),
      confirm: t("site.portalNotOne"),
      reject: t("site.boardReject"),
    };
  if (board === true)
    return {
      question: t("site.boardQuestion"),
      confirm: t("site.boardConfirm"),
      reject: t("site.boardReject"),
    };
  if (framed === true)
    return {
      question: t("site.framedQuestion"),
      confirm: t("site.framedConfirm"),
      reject: t("site.framedReject"),
    };
  return { question: t("site.question"), confirm: t("site.confirm"), reject: t("site.reject") };
}

interface SiteAnswer {
  readonly label: string;
  /** What the computer hears. */
  readonly confirmed: boolean;
}

/** The card's two answers, the main one first. A portal is for the person to fill by hand. */
export function siteAnswers(t: TFunction, site: Site): readonly [SiteAnswer, SiteAnswer] {
  const { confirm, reject } = siteWords(t, site);
  const yes = { label: confirm, confirmed: true };
  const no = { label: reject, confirmed: false };
  return site.portal === true ? [no, yes] : [yes, no];
}

/** What the person reads before they answer, by the kind of site, a paragraph each. */
export function siteAbout(t: TFunction, { board, framed, portal, ashby }: Site): string[] {
  const kind =
    portal === true
      ? [t("site.portal")]
      : board === true
        ? [t("site.board"), t("site.boardRisk")]
        : [];
  return [
    ...kind,
    ...(framed === true ? [t("site.framed")] : []),
    ...(ashby === true ? [t("site.ashby")] : []),
  ];
}
