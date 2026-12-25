import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { LucideIcon } from "lucide-react-native";
import Monitor from "lucide-react-native/icons/monitor";
import Smartphone from "lucide-react-native/icons/smartphone";
import Unplug from "lucide-react-native/icons/unplug";
import Wifi from "lucide-react-native/icons/wifi";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { Screens } from "../screens.ts";
import { Button } from "../parts/Button.tsx";
import { Card } from "../parts/Card.tsx";
import { Icon } from "../parts/Icon.tsx";
import { Mark } from "../parts/Mark.tsx";
import { Notice } from "../parts/Notice.tsx";
import { Outside } from "../parts/Outside.tsx";
import { Page } from "../parts/Page.tsx";
import { Words } from "../parts/Words.tsx";
import { useBeside } from "../theme/look.tsx";
import { ICON, SPACE } from "../theme/tokens.ts";
import { useLink } from "../use.ts";
import { SettingsRow } from "./settings/SettingsRow.tsx";

interface NeedProps {
  readonly icon: LucideIcon;
  readonly text: string;
  readonly help?: string;
}

function Need({ icon, text, help }: NeedProps) {
  const beside = useBeside();
  return (
    <View
      accessible
      style={{ flexDirection: beside, alignItems: "flex-start", gap: SPACE.m, padding: SPACE.l }}
    >
      <Icon icon={icon} before={beside === "row" ? "body" : undefined} />
      <View style={{ flexGrow: beside === "row" ? 1 : 0, flexShrink: 1 }}>
        <Words>{text}</Words>
        {help === undefined ? null : (
          <Words size="small" tone="inkMuted">
            {help}
          </Words>
        )}
      </View>
    </View>
  );
}

/** Where the words of a need start, and so the lines between them. */
const AFTER_ICON = SPACE.l + ICON.text + SPACE.m;

/** What the app is for and what it needs, before a computer is connected. */
export function Welcome() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  const view = useLink();
  const removed = view.state === "alone" && view.removed;
  return (
    <Page
      footer={
        <Button
          kind="main"
          label={t("welcome.connect")}
          onPress={() => navigation.navigate("connect")}
        />
      }
    >
      {removed ? (
        <Notice
          icon={Unplug}
          tone="attention"
          title={t("welcome.removed")}
          help={t("welcome.removedHelp")}
        />
      ) : (
        <Outside>
          <Mark />
          <View style={{ gap: SPACE.s }}>
            <Words size="title" weight="strong" heading>
              {t("welcome.title")}
            </Words>
            <Words tone="inkMuted">{t("welcome.what")}</Words>
          </View>
        </Outside>
      )}
      <Card title={t("welcome.needs")} inset={AFTER_ICON}>
        <Need icon={Monitor} text={t("welcome.desktop")} help={t("welcome.desktopFrom")} />
        <Need icon={Wifi} text={t("welcome.network")} />
        <Need icon={Smartphone} text={t("welcome.access")} />
      </Card>
      <SettingsRow />
    </Page>
  );
}
