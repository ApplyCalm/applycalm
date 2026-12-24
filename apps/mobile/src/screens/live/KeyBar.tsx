import ArrowDown from "lucide-react-native/icons/arrow-down";
import ArrowLeft from "lucide-react-native/icons/arrow-left";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import ArrowRightToLine from "lucide-react-native/icons/arrow-right-to-line";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import KeyboardOff from "lucide-react-native/icons/keyboard-off";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { LivePage } from "../../live/live-page.ts";
import { IconButton } from "../../parts/IconButton.tsx";

/** The keys a phone's keyboard lacks, over it while the person types in the page. */
export function KeyBar({ page }: { readonly page: LivePage }) {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
      <IconButton
        icon={ArrowRightToLine}
        pointing
        label={t("live.keys.tab")}
        onPress={() => page.presses("Tab")}
      />
      {/* An arrow moves the way it points, in every language. */}
      <View style={{ flexDirection: "row", direction: "ltr" }}>
        <IconButton
          icon={ArrowLeft}
          label={t("live.keys.arrowLeft")}
          onPress={() => page.presses("ArrowLeft")}
        />
        <IconButton
          icon={ArrowUp}
          label={t("live.keys.arrowUp")}
          onPress={() => page.presses("ArrowUp")}
        />
        <IconButton
          icon={ArrowDown}
          label={t("live.keys.arrowDown")}
          onPress={() => page.presses("ArrowDown")}
        />
        <IconButton
          icon={ArrowRight}
          label={t("live.keys.arrowRight")}
          onPress={() => page.presses("ArrowRight")}
        />
      </View>
      <IconButton icon={KeyboardOff} label={t("live.keys.close")} onPress={page.stopsTyping} />
    </View>
  );
}
