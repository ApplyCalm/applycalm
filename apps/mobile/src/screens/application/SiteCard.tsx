import FilePen from "lucide-react-native/icons/file-pen";
import ShieldCheck from "lucide-react-native/icons/shield-check";
import UserPen from "lucide-react-native/icons/user-pen";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { Quoted } from "../../parts/Quoted.tsx";
import { Words } from "../../parts/Words.tsx";
import { SPACE } from "../../theme/tokens.ts";
import type { CardOf } from "./card.ts";
import { type Site, siteAbout, siteWords } from "./site-words.ts";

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
  const yes = () => answer(true);
  const hint = t("site.portalNotOneHint");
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
        {siteAbout(t, site).map((about) => (
          <Words key={about}>{about}</Words>
        ))}
        <View style={{ gap: SPACE.m }}>
          {site.portal === true ? (
            <>
              <Button kind="main" icon={UserPen} {...byHand} />
              <Button label={words.confirm} hint={hint} disabled={off} onPress={yes} />
              <Words size="small" tone="inkMuted">
                {hint}
              </Words>
            </>
          ) : (
            <>
              <Button
                kind="main"
                icon={site.board === true || site.framed === true ? FilePen : ShieldCheck}
                label={words.confirm}
                disabled={off}
                onPress={yes}
              />
              <Button {...byHand} />
            </>
          )}
        </View>
      </View>
    </Card>
  );
}
