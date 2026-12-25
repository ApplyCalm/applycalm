import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import SettingsIcon from "lucide-react-native/icons/settings";
import { useTranslation } from "react-i18next";
import { Card } from "../../parts/Card.tsx";
import { LinkRow, Square } from "../../parts/LinkRow.tsx";
import type { SettingsScreens } from "../../screens.ts";

/** The way to Settings while there is no tab bar yet, as without a computer. */
export function SettingsRow() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<SettingsScreens>>();
  return (
    <Card>
      <LinkRow
        mark={<Square icon={SettingsIcon} colour="purple" />}
        label={t("settings.title")}
        onPress={() => navigation.navigate("settings")}
      />
    </Card>
  );
}
