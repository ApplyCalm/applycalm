import {
  createNativeStackNavigator,
  type NativeStackNavigationOptions,
} from "@react-navigation/native-stack";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "react-native";
import briefcase from "../../assets/tabs/briefcase-business.png";
import file from "../../assets/tabs/file-text.png";
import inbox from "../../assets/tabs/inbox.png";
import cog from "../../assets/tabs/settings.png";
import { barOptions } from "../bar-options.ts";
import { Applications } from "../screens/Applications.tsx";
import { Cvs } from "../screens/Cvs.tsx";
import { NeedsYou } from "../screens/NeedsYou.tsx";
import { SettingsTab } from "../screens/Settings.tsx";
import { settingsPages } from "../screens/settings/pages.ts";
import type { SettingsScreens } from "../screens.ts";
import { useColours } from "../theme/look.tsx";
import { useLink } from "../use.ts";
import { PhoneTabs } from "./PhoneTabs.tsx";
import { badgeOf, countWaiting, type Tab, TABS } from "./tab-list.ts";

const Needs = createNativeStackNavigator<{ readonly needsYou: undefined }>();
const All = createNativeStackNavigator<{ readonly applications: undefined }>();
const Own = createNativeStackNavigator<{ readonly cvs: undefined }>();
const Settings = createNativeStackNavigator<SettingsScreens>();

function useBar(): NativeStackNavigationOptions {
  return barOptions(useColours(), useColorScheme() === "dark");
}

/** The first page of a tab has a large title, which the page draws itself (parts/Page.tsx). */
const LARGE: NativeStackNavigationOptions = { headerShown: false };

function NeedsStack() {
  const { t } = useTranslation();
  return (
    <Needs.Navigator screenOptions={useBar()}>
      <Needs.Screen
        name="needsYou"
        component={NeedsYou}
        options={{ title: t("needs.title"), ...LARGE }}
      />
    </Needs.Navigator>
  );
}

function ApplicationsStack() {
  const { t } = useTranslation();
  return (
    <All.Navigator screenOptions={useBar()}>
      <All.Screen
        name="applications"
        component={Applications}
        options={{ title: t("applications.title"), ...LARGE }}
      />
    </All.Navigator>
  );
}

function CvsStack() {
  const { t } = useTranslation();
  return (
    <Own.Navigator screenOptions={useBar()}>
      <Own.Screen name="cvs" component={Cvs} options={{ title: t("cvs.title"), ...LARGE }} />
    </Own.Navigator>
  );
}

function SettingsStack() {
  const { t } = useTranslation();
  return (
    <Settings.Navigator screenOptions={useBar()}>
      <Settings.Screen
        name="settings"
        component={SettingsTab}
        options={{ title: t("settings.title"), ...LARGE }}
      />
      {settingsPages(t).map((page) => (
        <Settings.Screen key={page.name} {...page} />
      ))}
    </Settings.Navigator>
  );
}

const titles = (t: TFunction): Readonly<Record<Tab, string>> => ({
  needsYouTab: t("needs.title"),
  applicationsTab: t("applications.title"),
  cvsTab: t("cvs.title"),
  settingsTab: t("settings.title"),
});
const ICONS: Readonly<Record<Tab, number>> = {
  needsYouTab: inbox,
  applicationsTab: briefcase,
  cvsTab: file,
  settingsTab: cog,
};
const STACKS = {
  needsYouTab: NeedsStack,
  applicationsTab: ApplicationsStack,
  cvsTab: CvsStack,
  settingsTab: SettingsStack,
} as const;

/** The first page of each tab, and the pages a tab opens under the bar. */
export function TabbedScreens() {
  const { t } = useTranslation();
  const view = useLink();
  const count = view.state === "paired" ? countWaiting(view) : 0;
  const marks = { badge: badgeOf(count), spoken: t("tab.waiting", { count }) };
  return (
    <PhoneTabs.Navigator>
      {TABS.map((tab) => (
        <PhoneTabs.Screen
          key={tab}
          name={tab}
          component={STACKS[tab]}
          options={{
            title: titles(t)[tab],
            icon: ICONS[tab],
            ...(tab === "needsYouTab" ? marks : {}),
          }}
        />
      ))}
    </PhoneTabs.Navigator>
  );
}
