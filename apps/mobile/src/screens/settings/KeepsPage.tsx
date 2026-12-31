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
  return (
    <Page>
      <Card>
        <View style={{ gap: SPACE.m, padding: SPACE.l }}>
          <Words>{t("settings.keepsHere")}</Words>
          <Words tone="inkMuted">{t("settings.keepsNot")}</Words>
          {Platform.OS === "ios" ? (
            <>
              <Words tone="inkMuted">{t("settings.keepsLock")}</Words>
              {notices === undefined ? null : <Words tone="inkMuted">{t("notices.keeps")}</Words>}
              <Words tone="inkMuted">{t("settings.keepsAfter")}</Words>
            </>
          ) : null}
        </View>
      </Card>
    </Page>
  );
}
