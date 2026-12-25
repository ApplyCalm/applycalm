import {
  createNativeStackNavigator,
  type NativeStackNavigationOptions,
} from "@react-navigation/native-stack";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useColorScheme, useWindowDimensions } from "react-native";
import inbox from "../../assets/tabs/inbox.png";
import cog from "../../assets/tabs/settings.png";
import { barOptions, largeOptions } from "../bar-options.ts";
import { NeedsYou } from "../screens/NeedsYou.tsx";
import { SettingsTab } from "../screens/Settings.tsx";
import { settingsPages } from "../screens/settings/pages.ts";
import type { SettingsScreens } from "../screens.ts";
import { useColours } from "../theme/look.tsx";
import { useLink } from "../use.ts";
import { PhoneTabs } from "./PhoneTabs.tsx";
import { badgeOf, type Tab, TABS } from "./tab-list.ts";

const Needs = createNativeStackNavigator<{ readonly needsYou: undefined }>();
const Settings = createNativeStackNavigator<SettingsScreens>();

function useBar(): NativeStackNavigationOptions {
  return barOptions(useColours(), useColorScheme() === "dark");
}

const useLargeBar = (): NativeStackNavigationOptions =>
  largeOptions(useColours(), useWindowDimensions().fontScale);

function NeedsStack() {
  const { t } = useTranslation();
  const large = useLargeBar();
  return (
    <Needs.Navigator screenOptions={useBar()}>
      <Needs.Screen
        name="needsYou"
        component={NeedsYou}
        options={{ title: t("needs.title"), ...large }}
      />
    </Needs.Navigator>
  );
}

function SettingsStack() {
  const { t } = useTranslation();
  const large = useLargeBar();
  return (
    <Settings.Navigator screenOptions={useBar()}>
      <Settings.Screen
        name="settings"
        component={SettingsTab}
        options={{ title: t("settings.title"), ...large }}
      />
      {settingsPages(t).map((page) => (
        <Settings.Screen key={page.name} {...page} />
      ))}
    </Settings.Navigator>
  );
}

const titles = (t: TFunction): Readonly<Record<Tab, string>> => ({
  needsYouTab: t("needs.title"),
  settingsTab: t("settings.title"),
});
const ICONS: Readonly<Record<Tab, number>> = { needsYouTab: inbox, settingsTab: cog };
const STACKS = { needsYouTab: NeedsStack, settingsTab: SettingsStack } as const;

/** The first page of each tab, and the pages a tab opens under the bar. */
export function TabbedScreens() {
  const { t } = useTranslation();
  const view = useLink();
  const waiting = view.state === "paired" ? (view.waiting ?? []) : [];
  const badges: Partial<Record<Tab, string | undefined>> = {
    needsYouTab: badgeOf(waiting.length),
  };
  return (
    <PhoneTabs.Navigator>
      {TABS.map((tab) => (
        <PhoneTabs.Screen
          key={tab}
          name={tab}
          component={STACKS[tab]}
          options={{ title: titles(t)[tab], icon: ICONS[tab], badge: badges[tab] }}
        />
      ))}
    </PhoneTabs.Navigator>
  );
}
