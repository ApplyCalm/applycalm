import ArrowDown from "lucide-react-native/icons/arrow-down";
import ArrowLeft from "lucide-react-native/icons/arrow-left";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { LivePage } from "@applycalm/core/phone-side/live/live-page";
import { Button } from "../../parts/Button.tsx";
import { IconButton } from "../../parts/IconButton.tsx";
import { MOST, SPACE } from "../../theme/tokens.ts";

/** The keys a phone's keyboard lacks, over it while the person types in the page. */
export function KeyBar({ page }: { readonly page: LivePage }) {
  const { t } = useTranslation();
  const arrows = [
    { icon: ArrowLeft, label: t("live.keys.arrowLeft"), key: "ArrowLeft" },
    { icon: ArrowUp, label: t("live.keys.arrowUp"), key: "ArrowUp" },
    { icon: ArrowDown, label: t("live.keys.arrowDown"), key: "ArrowDown" },
    { icon: ArrowRight, label: t("live.keys.arrowRight"), key: "ArrowRight" },
  ] as const;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      <View>
        <Button
          kind="quiet"
          label={t("live.keys.next")}
          hint={t("live.keys.nextHint")}
          maxFontSizeMultiplier={MOST.bar}
          onPress={() => page.presses("Tab")}
        />
      </View>
      {/* An arrow moves the way it points, in every language. */}
      <View style={{ flexDirection: "row", flexShrink: 1, direction: "ltr" }}>
        {arrows.map(({ icon, label, key }) => (
          <IconButton key={key} {...{ icon, label }} shrinks onPress={() => page.presses(key)} />
        ))}
      </View>
      <View style={{ marginEnd: -SPACE.s }}>
        <Button
          kind="quiet"
          label={t("live.keys.done")}
          hint={t("live.keys.doneHint")}
          maxFontSizeMultiplier={MOST.bar}
          onPress={page.stopsTyping}
        />
      </View>
    </View>
  );
}
