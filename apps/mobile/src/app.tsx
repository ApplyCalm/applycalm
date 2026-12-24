// The app's frame: the person's language and look, the connection while the app is in front, and
// which screens there are.
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  useNavigation,
} from "@react-navigation/native";
import {
  createNativeStackNavigator,
  type NativeStackNavigationOptions,
  type NativeStackNavigationProp,
} from "@react-navigation/native-stack";
import type { TFunction } from "i18next";
import SettingsIcon from "lucide-react-native/icons/settings";
import { useEffect, useMemo } from "react";
import { I18nextProvider, useTranslation } from "react-i18next";
import {
  Appearance,
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StatusBar,
  useColorScheme,
  View,
} from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { isRightToLeft, type Language } from "./languages.ts";
import { fitsDirection, turnFor } from "./native/direction.ts";
import { usePhoneLanguage } from "./native/this-phone.ts";
import { Cover } from "./parts/Cover.tsx";
import { Icon } from "./parts/Icon.tsx";
import { link, settings } from "./phone.ts";
import { Application } from "./screens/Application.tsx";
import { Connect } from "./screens/Connect.tsx";
import { CvPages } from "./screens/CvPages.tsx";
import { groupOf } from "./screens/group.ts";
import { Languages } from "./screens/Languages.tsx";
import { Live } from "./screens/Live.tsx";
import { NeedsYou } from "./screens/NeedsYou.tsx";
import { Settings } from "./screens/Settings.tsx";
import { Unreadable } from "./screens/Unreadable.tsx";
import { Welcome } from "./screens/Welcome.tsx";
import { useColours, useLanguage } from "./theme/look.tsx";
import { type Colours, FACE, ICON, SIZE, SPACE, TOUCH, WEIGHT } from "./theme/tokens.ts";
import { useLink, useSettings } from "./use.ts";
import { wordsIn } from "./words.ts";

export type Screens = {
  readonly welcome: undefined;
  readonly connect: undefined;
  readonly unreadable: undefined;
  readonly needsYou: undefined;
  readonly application: { readonly application: string };
  /** The two that a card of an application opens. */
  readonly languages: { readonly application: string };
  readonly cvPages: { readonly application: string };
  readonly live: { readonly application: string };
  readonly settings: undefined;
};

const Stack = createNativeStackNavigator<Screens>();
const NAME = "ApplyCalm";
/** An iPhone lays its own round ground, of a finger's size, around what a bar holds. */
const BAR_BUTTON = Platform.OS === "ios" ? ICON.alone + SPACE.s : TOUCH;

function SettingsButton() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("settings.title")}
      onPress={() => navigation.navigate("settings")}
      style={{
        width: BAR_BUTTON,
        height: BAR_BUTTON,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon icon={SettingsIcon} tone="ink" size="alone" grows={false} />
    </Pressable>
  );
}

const settingsButton = () => <SettingsButton />;

const barLook = (colours: Colours, language: Language): NativeStackNavigationOptions => ({
  headerStyle: { backgroundColor: colours.surface },
  headerShadowVisible: false,
  headerTintColor: colours.ink,
  headerTitleAlign: "center",
  headerTitleStyle: {
    color: colours.ink,
    fontFamily: FACE[language],
    fontSize: SIZE.heading,
    fontWeight: WEIGHT.medium,
  },
  headerBackButtonDisplayMode: "minimal",
  contentStyle: { backgroundColor: colours.surface },
});

/** The screens of a phone that has a computer. */
const pairedScreens = (t: TFunction) => (
  <>
    <Stack.Screen name="needsYou" component={NeedsYou} options={{ title: t("needs.title") }} />
    <Stack.Screen name="application" component={Application} options={{ title: t("job.title") }} />
    <Stack.Screen name="languages" component={Languages} options={{ title: t("fit.language") }} />
    <Stack.Screen name="cvPages" component={CvPages} options={{ title: t("sentFile.made") }} />
    <Stack.Screen
      name="live"
      component={Live}
      // A drag along the page scrolls it. The way back starts at the edge of the screen alone.
      options={{ title: t("live.title"), fullScreenGestureEnabled: false }}
    />
  </>
);

function Navigator() {
  const { t } = useTranslation();
  const view = useLink();
  const colours = useColours();
  const language = useLanguage();
  const dark = useColorScheme() === "dark";
  if (view.state === "starting")
    return <View style={{ flex: 1, backgroundColor: colours.surface }} />;
  return (
    <Stack.Navigator
      screenOptions={({ route }) => ({
        ...barLook(colours, language),
        // An iPhone asks each screen, and would take the phone's own look and not the app's.
        statusBarStyle: dark ? "light" : "dark",
        ...(route.name === "settings" ? {} : { headerRight: settingsButton }),
      })}
    >
      {view.state === "paired" ? (
        pairedScreens(t)
      ) : view.state === "unreadable" ? (
        <Stack.Screen name="unreadable" component={Unreadable} options={{ title: NAME }} />
      ) : (
        <>
          <Stack.Screen name="welcome" component={Welcome} options={{ title: NAME }} />
          <Stack.Screen
            name="connect"
            component={Connect}
            options={{ title: t("connect.title") }}
          />
        </>
      )}
      <Stack.Screen
        name="settings"
        component={Settings}
        navigationKey={groupOf(view)}
        options={{ title: t("settings.title") }}
      />
    </Stack.Navigator>
  );
}

/** Keeps the connection while the app is in front. */
function useConnection(): void {
  useEffect(() => {
    const watching = AppState.addEventListener("change", (state) => {
      if (state === "active") link.front();
      if (state === "background") link.back();
    });
    // Android can build the screen again in an app that ran on, and tells nobody that came late.
    if (AppState.currentState === "background") link.back();
    else link.front();
    void link.start();
    return () => watching.remove();
  }, []);
}

function Shown({ language }: { readonly language: Language }) {
  const words = useMemo(() => wordsIn(language), [language]);
  const dark = useColorScheme() === "dark";
  const paired = useLink().state === "paired";
  useConnection();
  return (
    <I18nextProvider i18n={words}>
      <StatusBar barStyle={dark ? "light-content" : "dark-content"} />
      <NavigationContainer
        direction={isRightToLeft(language) ? "rtl" : "ltr"}
        theme={dark ? DarkTheme : DefaultTheme}
      >
        <KeyboardAvoidingView
          behavior="padding"
          // An iPhone's screens move over the keyboard by themselves (parts/Page.tsx).
          enabled={Platform.OS === "android"}
          style={{ flex: 1 }}
        >
          <Navigator />
        </KeyboardAvoidingView>
      </NavigationContainer>
      {paired ? <Cover /> : null}
    </I18nextProvider>
  );
}

export function App() {
  const { choices } = useSettings();
  const phones = usePhoneLanguage();
  const language = choices?.language === "system" ? phones : choices?.language;
  const turning = language !== undefined && !fitsDirection(language);
  useEffect(() => void settings.start(), []);
  useEffect(() => {
    if (choices !== undefined)
      Appearance.setColorScheme(choices.appearance === "system" ? "auto" : choices.appearance);
  }, [choices]);
  useEffect(() => {
    // The person chose the other direction, or the phone's own language changed since the last start.
    if (turning) void turnFor(language);
  }, [turning, language]);
  if (language === undefined || turning) return null;
  return (
    <SafeAreaProvider>
      <Shown language={language} />
    </SafeAreaProvider>
  );
}
