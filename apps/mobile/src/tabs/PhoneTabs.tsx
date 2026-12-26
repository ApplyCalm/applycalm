// The phone's own tab bar as a navigator, so each tab keeps its pages and where they were scrolled.
// react-native-screens draws the bar, and a second press on a tab takes it to its first page.
import {
  createNavigatorFactory,
  type DefaultNavigatorOptions,
  type NavigationProp,
  type ParamListBase,
  type RouterConfigOptions,
  type TabActionHelpers,
  TabActions,
  type TabNavigationState,
  TabRouter,
  type TabRouterOptions,
  type TypedNavigator,
  useNavigationBuilder,
} from "@react-navigation/native";
import { type ReactNode, useState } from "react";
import {
  type ImageSourcePropType,
  type NativeSyntheticEvent,
  Platform,
  useColorScheme,
  View,
} from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { Tabs, type TabSelectedEvent } from "react-native-screens";
import { SafeAreaView } from "react-native-screens/experimental";
import { isRightToLeft } from "../languages.ts";
import { Fade } from "../parts/Fade.tsx";
import { WindowInsets } from "../parts/window-insets.ts";
import { useColours, useLanguage } from "../theme/look.tsx";
import { onAndroid, onIPhone } from "./bar-look.ts";
import { asText, tabNamed } from "./tab-list.ts";

interface TabOptions {
  readonly title?: string;
  readonly icon?: ImageSourcePropType;
  /** What waits on it, in a word of one or two digits. */
  readonly badge?: string | undefined;
  /** What a screen reader says of the tab and of what waits on it, in place of its title. */
  readonly spoken?: string | undefined;
}

type State = TabNavigationState<ParamListBase>;
/** The bar itself handles a press, so no page hears of one. */
type Events = Record<string, { readonly data: undefined }>;
type Props = DefaultNavigatorOptions<
  ParamListBase,
  string | undefined,
  State,
  TabOptions,
  Events,
  NavigationProp<ParamListBase>
>;

type TabAction = Parameters<ReturnType<typeof TabRouter>["getStateForAction"]>[1];
const isAction = (action: unknown): action is TabAction =>
  typeof action === "object" && action !== null && "type" in action;

/** The library's own router, whose types name only the actions it knows. It passes over others. */
function tabRouter(options: TabRouterOptions) {
  const router = TabRouter(options);
  return {
    ...router,
    actionCreators: {
      jumpTo: (name: string, params?: object) => TabActions.jumpTo(name, params),
    },
    getStateForAction: (state: State, action: unknown, now: RouterConfigOptions) =>
      isAction(action) ? router.getStateForAction(state, action, now) : null,
  };
}

/** An iPhone says the number after the tab's title in words of its own. */
const badged = ({ badge, spoken }: TabOptions) =>
  Platform.OS === "android" && badge !== undefined
    ? { badgeValue: asText(badge), tabBarItemAccessibilityLabel: spoken }
    : { badgeValue: badge };

/** How high the page fades behind an iPhone's tab bar. */
const FADE = 104;

/** Android lays the bar over the pages of a tab, so they end where it starts. An iPhone's lists make
 * that room themselves and run out behind the bar. */
function AboveBar({ children }: { readonly children: ReactNode }) {
  const pages = <SafeAreaProvider>{children}</SafeAreaProvider>;
  return (
    <WindowInsets value={useSafeAreaInsets()}>
      {Platform.OS === "android" ? (
        <SafeAreaView edges={{ bottom: true }}>{pages}</SafeAreaView>
      ) : (
        <View style={{ flex: 1 }}>
          {pages}
          <Fade height={FADE} />
        </View>
      )}
    </WindowInsets>
  );
}

function TabNavigator(props: Props) {
  const { state, descriptors, navigation, render } = useNavigationBuilder<
    State,
    TabRouterOptions,
    TabActionHelpers<ParamListBase>,
    TabOptions,
    Events
  >(tabRouter, props);
  // The bar counts its changes and takes a request only with the count it has now.
  const [provenance, setProvenance] = useState(0);
  const colours = useColours();
  const language = useLanguage();
  const dark = useColorScheme() === "dark";
  const selected = ({ nativeEvent }: NativeSyntheticEvent<TabSelectedEvent>) => {
    setProvenance(nativeEvent.provenance);
    const tab = tabNamed(nativeEvent.selectedScreenKey);
    if (nativeEvent.actionOrigin === "programmatic-js" || tab === undefined) return;
    navigation.jumpTo(tab);
  };
  return render(
    <Tabs.Host
      navStateRequest={{
        selectedScreenKey: state.routes[state.index]?.name ?? "",
        baseProvenance: provenance,
      }}
      direction={isRightToLeft(language) ? "rtl" : "ltr"}
      colorScheme={dark ? "dark" : "light"}
      nativeContainerStyle={{ backgroundColor: colours.sunken }}
      onTabSelected={selected}
      onTabSelectionRejected={({ nativeEvent }) => setProvenance(nativeEvent.provenance)}
      ios={{ tabBarTintColor: colours.link }}
    >
      {state.routes.map(({ key, name }) => {
        const { title = name, icon, ...marks } = descriptors[key]?.options ?? {};
        return (
          <Tabs.Screen
            key={key}
            screenKey={name}
            title={title}
            {...badged(marks)}
            style={{ backgroundColor: colours.sunken }}
            {...(icon === undefined
              ? {}
              : { ios: onIPhone(colours, icon), android: onAndroid(colours, icon) })}
          >
            <AboveBar>{descriptors[key]?.render()}</AboveBar>
          </Tabs.Screen>
        );
      })}
    </Tabs.Host>,
  );
}

interface Bag {
  ParamList: ParamListBase;
  NavigatorID: string | undefined;
  State: State;
  ScreenOptions: TabOptions;
  EventMap: Events;
  NavigationList: Record<string, NavigationProp<ParamListBase>>;
  Navigator: typeof TabNavigator;
}

export const PhoneTabs: TypedNavigator<Bag> = createNavigatorFactory(TabNavigator)();
