import type { PhoneJob } from "@applycalm/core/phone-link/job";
import type { TFunction } from "i18next";
import FilePen from "lucide-react-native/icons/file-pen";
import ShieldCheck from "lucide-react-native/icons/shield-check";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { Quoted } from "../../parts/Quoted.tsx";
import { Words } from "../../parts/Words.tsx";
import { SPACE } from "../../theme/tokens.ts";
import type { CardOf } from "./card.ts";

type Site = NonNullable<PhoneJob["site"]>;

/** The question and its two answers, as the desktop's card has them for the same site. */
function siteWords(t: TFunction, { board, framed, portal }: Site) {
  if (board === true)
    return {
      question: portal === true ? t("site.portalQuestion") : t("site.boardQuestion"),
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

/** What the person reads before they answer, by the kind of site. */
function About({ site }: { readonly site: Site }) {
  const { t } = useTranslation();
  if (site.portal === true)
    return (
      <>
        <Words>{t("site.portal")}</Words>
        <Words>{t("site.portalCheck")}</Words>
      </>
    );
  return (
    <>
      {site.board === true ? (
        <>
          <Words>{t("site.board")}</Words>
          <Words>{t("site.boardRisk")}</Words>
        </>
      ) : null}
      {site.framed === true ? <Words>{t("site.framed")}</Words> : null}
      {site.ashby === true ? <Words>{t("site.ashby")}</Words> : null}
    </>
  );
}

/** Whether the site is the employer's. The site and its whole address show, with no part cut off. */
export function SiteCard({ job, open, off, site }: CardOf & { readonly site: Site }) {
  const { t } = useTranslation();
  const { domain, asked, address } = site;
  const words = siteWords(t, site);
  const answer = (confirmed: boolean) =>
    void open.press({
      name: "answerSite",
      input: { application: job.application, domain, asked, confirmed },
    });
  const byHand = { label: words.reject, disabled: off, onPress: () => answer(false) };
  return (
    <Card>
      <View style={{ gap: SPACE.l, padding: SPACE.l }}>
        <Words weight="medium" heading>
          {words.question}
        </Words>
        <Words size="heading" weight="medium" address selectable>
          {domain}
        </Words>
        <Quoted title={t("site.address")} text={address} address />
        <About site={site} />
        <View style={{ gap: SPACE.m }}>
          {/* By hand comes first on a portal, as the agent can type no national number. */}
          {site.portal === true ? <Button kind="main" {...byHand} /> : null}
          <Button
            kind={site.portal === true ? "quiet" : "main"}
            icon={site.board === true || site.framed === true ? FilePen : ShieldCheck}
            label={words.confirm}
            disabled={off}
            onPress={() => answer(true)}
          />
          {site.portal === true ? null : <Button {...byHand} />}
        </View>
      </View>
    </Card>
  );
}
