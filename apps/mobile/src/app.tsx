// The app's frame: the person's language and look, the connection while the app is in front, and
// which screens there are.
import {
  createNavigationContainerRef,
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
} from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import type { TFunction } from "i18next";
import { useEffect, useMemo } from "react";
import { I18nextProvider, useTranslation } from "react-i18next";
import {
  Appearance,
  AppState,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  useColorScheme,
  View,
} from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { barOptions } from "./bar-options.ts";
import { isRightToLeft, type Language } from "./languages.ts";
import type { Tap } from "@applycalm/core/phone-link/app-address";
import { useLockScreen } from "./lock-screen/use-lock-screen.ts";
import { fitsDirection, turnFor } from "./native/direction.ts";
import { usePhoneLanguage } from "./native/this-phone.ts";
import { useNotices } from "./notices/use-notices.ts";
import { readInFront } from "./once-in-front.ts";
import { Cover } from "./parts/Cover.tsx";
import { beforeLeaving, link, newNeeds, settings } from "./phone.ts";
import { Application } from "./screens/Application.tsx";
import { Connect } from "./screens/Connect.tsx";
import { Cv } from "./screens/Cv.tsx";
import { CvEdit } from "./screens/CvEdit.tsx";
import { CvEntries } from "./screens/CvEntries.tsx";
import { CvFile } from "./screens/CvFile.tsx";
import { CvLanguage } from "./screens/CvLanguage.tsx";
import { CvPages } from "./screens/CvPages.tsx";
import { CvSkills } from "./screens/CvSkills.tsx";
import { groupOf } from "./screens/group.ts";
import { FoundJobs } from "./screens/FoundJobs.tsx";
import { Languages } from "./screens/Languages.tsx";
import { Live } from "./screens/Live.tsx";
import { NewCv } from "./screens/NewCv.tsx";
import { NewCvEntry } from "./screens/NewCvEntry.tsx";
import { NewNeed } from "./screens/NewNeed.tsx";
import { PrepareJobs } from "./screens/PrepareJobs.tsx";
import { Searches } from "./screens/Searches.tsx";
import { SettingsPage } from "./screens/Settings.tsx";
import { Profile } from "./screens/Profile.tsx";
import { ProfileCurrency } from "./screens/ProfileCurrency.tsx";
import { ProfileForm } from "./screens/ProfileForm.tsx";
import { titleOf } from "./screens/profile/form-words.ts";
import { goesOver } from "./screens/goes-over.ts";
import { settingsPages } from "./screens/settings/pages.ts";
import { toApplication } from "./screens/to-application.ts";
import { toList } from "./screens/to-list.ts";
import { Unreadable } from "./screens/Unreadable.tsx";
import { Welcome } from "./screens/Welcome.tsx";
import type { Screens } from "./screens.ts";
import { TabbedScreens } from "./tabs/TabbedScreens.tsx";
import { useColours } from "./theme/look.tsx";
import { useLink, useSettings } from "./use.ts";
import { wordsIn } from "./words.ts";

const Stack = createNativeStackNavigator<Screens>();
const NAME = "ApplyCalm";
const navigation = createNavigationContainerRef<Screens>();
const moved = () => newNeeds.at(navigation.getCurrentRoute());
const over = {
  settles: () => Promise.all([...beforeLeaving].map((sends) => sends())),
  here: () => navigation.getCurrentRoute()?.key,
  hold: newNeeds.hold,
  opens: ({ application }: Tap) => {
    const stack = navigation.getRootState();
    if (stack === undefined) return;
    const view = link.view();
    const waiting = view.state === "paired" ? view.waiting : undefined;
    const goes =
      application === undefined ? toList(stack, waiting) : toApplication(application)(stack);
    if (goes !== undefined) navigation.dispatch(goes);
  },
};
/** It lies over the screen the person is at, which keeps what they typed there. */
const openOver = goesOver({
  ...over,
  shows: ({ application }) => newNeeds.shown().some((need) => need.application === application),
});
/** What the person tapped on the lock screen or a notification, whatever happens here. */
const openTapped = goesOver({ ...over, shows: () => true });
const opensTapped = (tap: Tap) => void openTapped(tap);
/** Which screen it is among those of its name. Without it a late answer or a way back could turn the
 * screen of one application into that of another. */
const ofApplication = ({ params }: { readonly params: Screens["application"] }) =>
  params.application;

const cvScreens = (t: TFunction) => (
  <>
    <Stack.Screen name="cv" component={Cv} options={{ title: t("cvs.one") }} />
    <Stack.Screen name="cvFile" component={CvFile} options={{ title: t("sentFile.made") }} />
    <Stack.Screen name="cvEdit" component={CvEdit} options={{ title: t("cvs.edit") }} />
    <Stack.Screen name="cvLanguage" component={CvLanguage} options={{ title: t("cvs.language") }} />
    <Stack.Screen name="cvEntries" component={CvEntries} options={{ title: t("cvs.addEntry") }} />
    <Stack.Screen name="cvSkills" component={CvSkills} options={{ title: t("cvs.skills") }} />
    <Stack.Screen name="newCv" component={NewCv} options={{ title: t("newCv.title") }} />
    <Stack.Screen
      name="newCvEntry"
      component={NewCvEntry}
      options={{ title: t("newCv.review.editTitle") }}
    />
  </>
);

const profileScreens = (t: TFunction) => (
  <>
    <Stack.Screen name="profile" component={Profile} options={{ title: t("profile.title") }} />
    <Stack.Screen
      name="profileForm"
      component={ProfileForm}
      options={({ route }) => ({ title: titleOf(t, route.params.of) })}
    />
    <Stack.Screen
      name="profileCurrency"
      component={ProfileCurrency}
      options={{ title: t("profile.currency") }}
    />
  </>
);

/** The searches for jobs, one of them, and the one yes to the jobs ticked in it. */
const searchScreens = (t: TFunction) => (
  <>
    <Stack.Screen name="searches" component={Searches} options={{ title: t("findJobs.title") }} />
    <Stack.Screen name="foundJobs" component={FoundJobs} options={{ title: t("finds.one") }} />
    <Stack.Screen
      name="prepareJobs"
      component={PrepareJobs}
      options={{ title: t("finds.prepare") }}
    />
  </>
);

/** The screens of a phone that has a computer. */
const pairedScreens = (t: TFunction) => (
  <>
    <Stack.Screen name="tabs" component={TabbedScreens} options={{ headerShown: false }} />
    <Stack.Screen
      name="application"
      component={Application}
      getId={ofApplication}
      options={{ title: t("job.title") }}
    />
    <Stack.Screen name="languages" component={Languages} options={{ title: t("fit.language") }} />
    <Stack.Screen name="cvPages" component={CvPages} options={{ title: t("sentFile.made") }} />
    {searchScreens(t)}
    {cvScreens(t)}
    {profileScreens(t)}
    <Stack.Screen
      name="live"
      component={Live}
      getId={ofApplication}
      // A drag along the page scrolls it. The way back starts at the edge of the screen alone.
      options={{ title: t("live.title"), fullScreenGestureEnabled: false }}
    />
  </>
);

/** Settings and its pages before a computer is connected. They are named by the group too, or they
 * would stay as the only screens when the group changes, with nowhere to go back to. */
const settingsScreens = (t: TFunction, group: string) => (
  <>
    <Stack.Screen
      name="settings"
      component={SettingsPage}
      navigationKey={group}
      options={{ title: t("settings.title") }}
    />
    {settingsPages(t).map((page) => (
      <Stack.Screen key={page.name} navigationKey={group} {...page} />
    ))}
  </>
);

function Navigator() {
  const { t } = useTranslation();
  const view = useLink();
  const colours = useColours();
  const dark = useColorScheme() === "dark";
  if (view.state === "starting")
    return <View style={{ flex: 1, backgroundColor: colours.sunken }} />;
  return (
    <Stack.Navigator screenOptions={barOptions(colours, dark)}>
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
      {view.state === "paired" ? null : settingsScreens(t, groupOf(view))}
    </Stack.Navigator>
  );
}

/** Keeps the connection while the app is in front. */
function useConnection(): void {
  useEffect(() => {
    // The cover hides the card as soon as the app is not in front, so its time stands still.
    let counts = AppState.currentState === "background" ? newNeeds.hold() : undefined;
    const watching = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        link.front();
        counts?.();
        counts = undefined;
      } else counts ??= newNeeds.hold();
      if (state === "background") link.back();
    });
    // Android can build the screen again in an app that ran on, and tells nobody that came late.
    if (AppState.currentState === "background") link.back();
    else link.front();
    void link.start();
    return () => {
      watching.remove();
      counts?.();
    };
  }, []);
}

function Shown({ language }: { readonly language: Language }) {
  const words = useMemo(() => wordsIn(language), [language]);
  const dark = useColorScheme() === "dark";
  const paired = useLink().state === "paired";
  useConnection();
  useLockScreen({ language, t: words.t, opens: opensTapped });
  useNotices({ language, t: words.t, opens: opensTapped });
  return (
    <I18nextProvider i18n={words}>
      <StatusBar barStyle={dark ? "light-content" : "dark-content"} />
      <NavigationContainer
        ref={navigation}
        onReady={moved}
        onStateChange={moved}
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
      <NewNeed onOpen={(application) => openOver({ application })} />
      {paired ? <Cover /> : null}
    </I18nextProvider>
  );
}

export function App() {
  const { choices } = useSettings();
  const phones = usePhoneLanguage();
  const language = choices?.language === "system" ? phones : choices?.language;
  const turning = language !== undefined && !fitsDirection(language);
  useEffect(() => readInFront(AppState, (isInFront) => settings.start(isInFront)), []);
  useEffect(() => {
    if (choices !== undefined)
      Appearance.setColorScheme(choices.appearance === "system" ? "auto" : choices.appearance);
  }, [choices]);
  useEffect(() => {
    // The person chose the other direction, or the phone's own language changed since the last start.
    if (turning) void turnFor(language);
  }, [turning, language]);
  if (language === undefined) return null;
  // The screens stay while they turn, out of sight, so that their bars turn before the restart.
  // react-native-screens tells an iPhone of left to right only as a change.
  return (
    <SafeAreaProvider style={{ opacity: turning ? 0 : 1 }}>
      <Shown language={language} />
    </SafeAreaProvider>
  );
}
