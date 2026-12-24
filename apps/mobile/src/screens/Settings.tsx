import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, View } from "react-native";
import { Card } from "../parts/Card.tsx";
import { Page } from "../parts/Page.tsx";
import { Said } from "../parts/Said.tsx";
import { Words } from "../parts/Words.tsx";
import { settings } from "../phone.ts";
import type { Appearance } from "../settings/app-settings.ts";
import { SPACE } from "../theme/tokens.ts";
import { useLink, useSettings } from "../use.ts";
import { Choice } from "./Choice.tsx";
import { ComputerCard } from "./ComputerCard.tsx";
import { LanguageChoice } from "./LanguageChoice.tsx";

const APPEARANCES = ["system", "light", "dark"] as const;
const looks = (t: TFunction): Readonly<Record<Appearance, string>> => ({
  system: t("settings.followPhone"),
  light: t("settings.light"),
  dark: t("settings.dark"),
});

/** What the phone keeps, so a person knows before they lend, sell or lose it. */
function Keeps() {
  const { t } = useTranslation();
  return (
    <Card title={t("settings.keeps")}>
      <View style={{ gap: SPACE.m, padding: SPACE.l }}>
        <Words>{t("settings.keepsHere")}</Words>
        <Words tone="inkMuted">{t("settings.keepsNot")}</Words>
        {Platform.OS === "ios" ? <Words tone="inkMuted">{t("settings.keepsAfter")}</Words> : null}
      </View>
    </Card>
  );
}

export function Settings() {
  const { t } = useTranslation();
  const view = useLink();
  const { choices, unread } = useSettings();
  const [kept, setKept] = useState(true);
  const chooseLook = (appearance: Appearance) =>
    void settings.choose({ appearance }).then(
      () => setKept(true),
      () => setKept(false),
    );
  if (choices === undefined) return null;
  return (
    <Page>
      {view.state === "paired" ? (
        <ComputerCard host={view.host} connection={view.connection} />
      ) : null}
      {unread || !kept ? (
        <Said tone="danger">{kept ? t("settings.unread") : t("settings.notSaved")}</Said>
      ) : null}
      <LanguageChoice chosen={choices.language} onKept={setKept} />
      <Card title={t("settings.appearance")}>
        {APPEARANCES.map((look) => (
          <Choice
            key={look}
            label={looks(t)[look]}
            chosen={choices.appearance === look}
            onChoose={() => chooseLook(look)}
          />
        ))}
      </Card>
      <Keeps />
    </Page>
  );
}
