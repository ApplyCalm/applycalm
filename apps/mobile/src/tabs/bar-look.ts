// How the phone's own tab bar looks: its shape is the phone's, and the colours are the app's.
import type { ImageSourcePropType } from "react-native";
import type { TabsScreenPropsAndroid, TabsScreenPropsIOS } from "react-native-screens";
import { type Colours, SIZE, WEIGHT } from "../theme/tokens.ts";

export function onIPhone(colours: Colours, imageSource: ImageSourcePropType): TabsScreenPropsIOS {
  const state = (tone: string) => ({
    tabBarItemTitleFontSize: SIZE.tab,
    tabBarItemTitleFontWeight: WEIGHT.strong,
    tabBarItemTitleFontColor: tone,
    tabBarItemIconColor: tone,
    tabBarItemBadgeBackgroundColor: colours.stop,
  });
  const item = { normal: state(colours.ink), selected: state(colours.link) };
  const look = { stacked: item, inline: item, compactInline: item };
  return {
    icon: { type: "templateSource", templateSource: imageSource },
    standardAppearance: look,
    scrollEdgeAppearance: look,
  };
}

const inTone = (tone: string) => ({ tabBarItemTitleFontColor: tone, tabBarItemIconColor: tone });

export function onAndroid(
  colours: Colours,
  imageSource: ImageSourcePropType,
): TabsScreenPropsAndroid {
  return {
    icon: { type: "imageSource", imageSource },
    standardAppearance: {
      tabBarBackgroundColor: colours.raised,
      tabBarItemRippleColor: colours.lit,
      tabBarItemLabelVisibilityMode: "labeled",
      normal: inTone(colours.ink),
      selected: inTone(colours.link),
      tabBarItemActiveIndicatorColor: colours.lit,
      tabBarItemTitleSmallLabelFontSize: SIZE.tab,
      tabBarItemTitleLargeLabelFontSize: SIZE.tab,
      tabBarItemTitleFontWeight: WEIGHT.strong,
      tabBarItemBadgeBackgroundColor: colours.stop,
      tabBarItemBadgeTextColor: colours.onAction,
    },
  };
}
