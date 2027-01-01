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
import { type Site, siteAbout, siteAnswers, siteWords } from "./site-words.ts";

interface SiteCardProps extends CardOf {
  readonly site: Site;
  readonly onOpen: () => void;
}

/** Whether the site is the employer's. The site and its whole address show, with no part cut off. */
export function SiteCard({ job, open, off, site, onOpen }: SiteCardProps) {
  const { t } = useTranslation();
  const { domain, asked, address } = site;
  const [main, other] = siteAnswers(t, site);
  const answer = (confirmed: boolean) =>
    void open.press({
      name: "answerSite",
      input: { application: job.application, domain, asked, confirmed },
    });
  // A job board that is no portal gets the board's own card first, which says what follows.
  const says = site.portal === true && site.onBoard !== true;
  const hint = says ? t("site.portalNotOneHint") : undefined;
  return (
    <Card>
      <View style={{ gap: SPACE.l, padding: SPACE.l }}>
        <Marked {...needMark("site")} text={t("job.site")} state />
        <Words size="heading" weight="strong" heading>
          {siteWords(t, site).question}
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
          <Button
            kind="main"
            label={main.label}
            disabled={off}
            onPress={() => answer(main.confirmed)}
          />
          <Button
            label={other.label}
            {...(hint === undefined ? {} : { hint })}
            disabled={off}
            onPress={() => answer(other.confirmed)}
          />
          {hint === undefined ? null : (
            <Words size="small" tone="inkMuted">
              {hint}
            </Words>
          )}
        </View>
      </View>
    </Card>
  );
}
