import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { Marked } from "../../parts/Marked.tsx";
import { Quoted } from "../../parts/Quoted.tsx";
import { Words } from "../../parts/Words.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { needMark } from "../need-words.ts";
import type { CardOf } from "./card.ts";
import { OpenAskedSite } from "./OpenAskedSite.tsx";
import { type Site, siteAbout, siteWords } from "./site-words.ts";

interface SiteCardProps extends CardOf {
  readonly site: Site;
  readonly onOpen: () => void;
}

/** Whether the site is the employer's. The site and its whole address show, with no part cut off. */
export function SiteCard({ job, open, off, site, onOpen }: SiteCardProps) {
  const { t } = useTranslation();
  const { domain, asked, address } = site;
  const words = siteWords(t, site);
  const answer = (confirmed: boolean) =>
    void open.press({
      name: "answerSite",
      input: { application: job.application, domain, asked, confirmed },
    });
  const yes = () => answer(true);
  // A job board that is no portal gets the board's own card first, which says what follows.
  const hint = site.onBoard === true ? undefined : t("site.portalNotOneHint");
  const byHand = { label: words.reject, disabled: off, onPress: () => answer(false) };
  return (
    <Card>
      <View style={{ gap: SPACE.l, padding: SPACE.l }}>
        <Marked {...needMark("site")} text={t("job.site")} state />
        <Words size="heading" weight="strong" heading>
          {words.question}
        </Words>
        <Quoted title={t("site.address")} site={domain} text={address} />
        <OpenAskedSite
          {...{ off, onOpen }}
          card={{ application: job.application, domain, asked }}
        />
        {siteAbout(t, site).map((about) => (
          <Words key={about}>{about}</Words>
        ))}
        <View style={{ gap: SPACE.m }}>
          {site.portal === true ? (
            <>
              <Button kind="main" {...byHand} />
              <Button
                label={words.confirm}
                {...(hint === undefined ? {} : { hint })}
                disabled={off}
                onPress={yes}
              />
              {hint === undefined ? null : (
                <Words size="small" tone="inkMuted">
                  {hint}
                </Words>
              )}
            </>
          ) : (
            <>
              <Button kind="main" label={words.confirm} disabled={off} onPress={yes} />
              <Button {...byHand} />
            </>
          )}
        </View>
      </View>
    </Card>
  );
}
