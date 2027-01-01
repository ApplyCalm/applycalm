import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { TFunction } from "i18next";
import CircleQuestionMark from "lucide-react-native/icons/circle-question-mark";
import Languages from "lucide-react-native/icons/languages";
import Lock from "lucide-react-native/icons/lock";
import Moon from "lucide-react-native/icons/moon";
import Sun from "lucide-react-native/icons/sun";
import SunMoon from "lucide-react-native/icons/sun-moon";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { LANGUAGE_NAMES } from "../languages.ts";
import { Card } from "../parts/Card.tsx";
import { AFTER_SQUARE, LinkRow, Square } from "../parts/LinkRow.tsx";
import { Outside } from "../parts/Outside.tsx";
import { Page } from "../parts/Page.tsx";
import { Said } from "../parts/Said.tsx";
import { Segmented } from "../parts/Segmented.tsx";
import { SectionTitle } from "../parts/SectionTitle.tsx";
import { link, lockScreen, notices, settings } from "../phone.ts";
import type { SettingsScreens } from "../screens.ts";
import { lockScreenOn, type Appearance } from "../settings/app-settings.ts";
import { useLanguage } from "../theme/look.tsx";
import { SPACE } from "../theme/tokens.ts";
import { useLink, useSettings } from "../use.ts";
import { ComputerRow } from "./settings/ComputerRow.tsx";
import { Forget } from "./settings/Forget.tsx";
import { LockScreenCard } from "./settings/LockScreenCard.tsx";
import { NoticesCard, NoticesStanding } from "./settings/NoticesCard.tsx";
import { PhoneNameRow } from "./settings/PhoneNameRow.tsx";

const looks = (t: TFunction) =>
  [
    { value: "system", label: t("settings.system"), icon: SunMoon },
    { value: "light", label: t("settings.light"), icon: Sun },
    { value: "dark", label: t("settings.dark"), icon: Moon },
  ] as const;

interface ThisAppProps {
  /** What the computer calls this phone, if it said so. */
  readonly phone: string | undefined;
}

/** The pages about this app, each behind its own colour. */
function ThisApp({ phone }: ThisAppProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const navigation = useNavigation<NativeStackNavigationProp<SettingsScreens>>();
  return (
    <>
      <Card title={t("settings.app")} inset={AFTER_SQUARE}>
        <LinkRow
          mark={<Square icon={Languages} colour="blue" />}
          label={t("settings.language")}
          value={LANGUAGE_NAMES[language]}
          onPress={() => navigation.navigate("language")}
        />
        {phone === undefined ? null : <PhoneNameRow name={phone} />}
      </Card>
      <Card inset={AFTER_SQUARE}>
        <LinkRow
          mark={<Square icon={Lock} colour="teal" />}
          label={t("settings.keeps")}
          onPress={() => navigation.navigate("keeps")}
        />
        <LinkRow
          mark={<Square icon={CircleQuestionMark} colour="amber" />}
          label={t("settings.help")}
          onPress={() => navigation.navigate("help")}
        />
      </Card>
    </>
  );
}

/** The computer, the look, the language and what the phone keeps. `large` is its title as a tab. */
export function Settings({ large }: { readonly large?: string }) {
  const { t } = useTranslation();
  const view = useLink();
  const { choices, unread } = useSettings();
  const [kept, setKept] = useState(true);
  const navigation = useNavigation<NativeStackNavigationProp<SettingsScreens>>();
  const chooseLook = (appearance: Appearance) =>
    void settings.choose({ appearance }).then(
      () => setKept(true),
      () => setKept(false),
    );
  if (choices === undefined) return null;
  const computer = link.computer();
  const notified = computer !== undefined && choices.notices === computer;
  return (
    <Page {...(large === undefined ? {} : { large })}>
      {view.state === "paired" ? (
        <Card note={t("settings.keepsShort")}>
          <ComputerRow {...view} name={view.name} onPress={() => navigation.navigate("computer")} />
        </Card>
      ) : null}
      {unread || !kept ? (
        <Outside>
          <Said tone="danger">{kept ? t("settings.unread") : t("settings.notSaved")}</Said>
        </Outside>
      ) : null}
      <View style={{ gap: SPACE.s }}>
        <SectionTitle>{t("settings.appearance")}</SectionTitle>
        <Segmented
          label={t("settings.appearance")}
          parts={looks(t)}
          chosen={choices.appearance}
          onChoose={chooseLook}
        />
      </View>
      {lockScreen === undefined ? null : (
        <LockScreenCard of={lockScreen} on={lockScreenOn(choices)} />
      )}
      {notices === undefined ? null : view.state === "paired" ? (
        <NoticesCard of={notices} on={notified} />
      ) : (
        <NoticesStanding of={notices} />
      )}
      <ThisApp phone={view.state === "paired" ? view.phone : undefined} />
      {view.state === "paired" ? <Forget notified={notified} /> : null}
    </Page>
  );
}

export function SettingsTab() {
  const { t } = useTranslation();
  return <Settings large={t("settings.title")} />;
}

/** Settings before a computer is connected, under a bar with the way back. */
export const SettingsPage = () => <Settings />;
