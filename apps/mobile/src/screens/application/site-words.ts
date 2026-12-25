// The words of a site card, as the desktop's card has them for the same site.
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import type { TFunction } from "i18next";

export type Site = NonNullable<PhoneJob["site"]>;

interface SiteWords {
  readonly question: string;
  readonly confirm: string;
  readonly reject: string;
}

/** The question and its two answers. */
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
