import { useTranslation } from "react-i18next";
import { Platform, View } from "react-native";
import { Card } from "../../parts/Card.tsx";
import { Page } from "../../parts/Page.tsx";
import { Words } from "../../parts/Words.tsx";
import { notices } from "../../phone.ts";
import { SPACE } from "../../theme/tokens.ts";

/** What the phone keeps, so a person knows before they lend, sell or lose it. */
export function KeepsPage() {
  const { t } = useTranslation();
  const ios = Platform.OS === "ios";
  const keeps = ios ? t("notices.keeps") : t("notices.keepsGoogle");
  return (
    <Page>
      <Card>
        <View style={{ gap: SPACE.m, padding: SPACE.l }}>
          <Words>{t("settings.keepsHere")}</Words>
          <Words tone="inkMuted">{t("settings.keepsNot")}</Words>
          {ios ? <Words tone="inkMuted">{t("settings.keepsLock")}</Words> : null}
          {notices === undefined ? null : <Words tone="inkMuted">{keeps}</Words>}
          {ios ? <Words tone="inkMuted">{t("settings.keepsAfter")}</Words> : null}
        </View>
      </Card>
    </Page>
  );
}
