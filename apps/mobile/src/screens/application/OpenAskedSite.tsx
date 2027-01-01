import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { type AskedSite, type Opened, openAskedSite } from "@applycalm/core/phone-side/asked-site";
import { Button } from "../../parts/Button.tsx";
import { Words } from "../../parts/Words.tsx";
import { link } from "../../phone.ts";
import { SPACE } from "../../theme/tokens.ts";
import { useIsHere } from "../../use.ts";

interface OpenAskedSiteProps {
  readonly card: AskedSite;
  readonly off: boolean;
  /** Shows the application's live page, which the opened page is on. */
  readonly onOpen: () => void;
}

/** Opens the page the card asks about, so the person can look at the site before they answer. */
export function OpenAskedSite({ card, off, onOpen }: OpenAskedSiteProps) {
  const { t } = useTranslation();
  const isHere = useIsHere();
  const [came, setCame] = useState<Opened | "opening">();
  const press = async () => {
    setCame("opening");
    const opened = await openAskedSite(link, card);
    if (!isHere()) return;
    setCame(opened);
    if (opened === "opened") onOpen();
  };
  const opening = came === "opening";
  const words = opening ? t("job.openingSite") : t("job.openSite");
  return (
    <View style={{ gap: SPACE.s }}>
      <Button kind="quiet" label={words} disabled={off || opening} onPress={() => void press()} />
      {came === "failed" || came === "updateComputer" ? (
        <Words size="small" tone="danger" accessibilityLiveRegion="polite">
          {came === "failed" ? t("site.openFailed") : t("job.openSiteTooOld")}
        </Words>
      ) : null}
    </View>
  );
}
