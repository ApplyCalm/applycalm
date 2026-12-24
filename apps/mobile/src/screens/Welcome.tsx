import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { LucideIcon } from "lucide-react-native";
import Link from "lucide-react-native/icons/link";
import Monitor from "lucide-react-native/icons/monitor";
import Smartphone from "lucide-react-native/icons/smartphone";
import Unplug from "lucide-react-native/icons/unplug";
import Wifi from "lucide-react-native/icons/wifi";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { Screens } from "../app.tsx";
import { Button } from "../parts/Button.tsx";
import { Card } from "../parts/Card.tsx";
import { Icon } from "../parts/Icon.tsx";
import { Mark } from "../parts/Mark.tsx";
import { Notice } from "../parts/Notice.tsx";
import { Page } from "../parts/Page.tsx";
import { Words } from "../parts/Words.tsx";
import { useBeside } from "../theme/look.tsx";
import { SPACE } from "../theme/tokens.ts";
import { useLink } from "../use.ts";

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
      <Icon icon={icon} before="body" />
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

/** What the app is for and what it needs, before a computer is connected. */
export function Welcome() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  const view = useLink();
  const removed = view.state === "alone" && view.removed;
  return (
    <Page>
      {removed ? (
        <Notice
          icon={Unplug}
          tone="attention"
          title={t("welcome.removed")}
          help={t("welcome.removedHelp")}
        />
      ) : (
        <View style={{ gap: SPACE.l }}>
          <Mark />
          <View style={{ gap: SPACE.s }}>
            <Words size="title" weight="medium" heading>
              {t("welcome.title")}
            </Words>
            <Words tone="inkMuted">{t("welcome.what")}</Words>
          </View>
        </View>
      )}
      <Card title={t("welcome.needs")}>
        <Need icon={Monitor} text={t("welcome.desktop")} help={t("welcome.desktopFrom")} />
        <Need icon={Wifi} text={t("welcome.network")} />
        <Need icon={Smartphone} text={t("welcome.access")} />
      </Card>
      <Button
        kind="main"
        icon={Link}
        label={t("welcome.connect")}
        onPress={() => navigation.navigate("connect")}
      />
    </Page>
  );
}
