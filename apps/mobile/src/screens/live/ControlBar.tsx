import ArrowLeft from "lucide-react-native/icons/arrow-left";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import Hand from "lucide-react-native/icons/hand";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { PixelRatio, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Line } from "../../live/line.ts";
import type { LivePage, PageShown } from "../../live/live-page.ts";
import { Button } from "../../parts/Button.tsx";
import { Icon } from "../../parts/Icon.tsx";
import { IconButton } from "../../parts/IconButton.tsx";
import { Said } from "../../parts/Said.tsx";
import { useColours, useLanguage } from "../../theme/look.tsx";
import { HAIRLINE, LINE_HEIGHT, MOST, SIZE, SPACE } from "../../theme/tokens.ts";
import { lineLooks } from "./line-words.ts";

/** Room for two lines, and for the most it ever needed, as the page changes size with it. */
function Told({ line }: { readonly line: Line | undefined }) {
  const [most, setMost] = useState(0);
  const { t } = useTranslation();
  const language = useLanguage();
  const row =
    Math.round(SIZE.small * LINE_HEIGHT[language]) * Math.min(PixelRatio.getFontScale(), MOST.bar);
  // A phone draws two lines a part of a point higher than they are, and that must not move the page.
  const room = Math.ceil(row * 2) + 1;
  const look = line === undefined ? undefined : lineLooks(t)[line];
  return (
    <View
      onLayout={({ nativeEvent: { layout } }) =>
        setMost((before) => Math.max(before, layout.height))
      }
      style={{ minHeight: Math.max(room, most), justifyContent: "center" }}
    >
      {look === undefined ? null : (
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: SPACE.s }}>
          <Icon icon={look.icon} tone={look.tone} before="small" />
          <Said size="small" fills maxFontSizeMultiplier={MOST.bar}>
            {look.text}
          </Said>
        </View>
      )}
    </View>
  );
}

interface ControlBarProps {
  readonly page: LivePage;
  readonly shown: PageShown;
  readonly line: Line | undefined;
  /** Whether the computer hears the phone, and no button's answer is still to come. */
  readonly ready: boolean;
}

/** Who drives, and the buttons that change it or move the page. */
export function ControlBar({ page, shown, line, ready }: ControlBarProps) {
  const { t } = useTranslation();
  const colours = useColours();
  const { bottom } = useSafeAreaInsets();
  const { yours, locked, bar, drawn } = shown;
  const drives = ready && yours;
  return (
    <View
      style={{
        gap: SPACE.s,
        paddingTop: SPACE.s,
        paddingBottom: bottom + SPACE.s,
        paddingHorizontal: SPACE.l,
        borderTopWidth: HAIRLINE,
        borderTopColor: colours.line,
        backgroundColor: colours.surface,
      }}
    >
      <Told line={line} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE.s }}>
        <IconButton
          icon={ArrowLeft}
          pointing
          label={t("browser.back")}
          disabled={!drives || bar?.canGoBack !== true}
          onPress={() => void page.goBack()}
        />
        <IconButton
          icon={ArrowRight}
          pointing
          label={t("browser.forward")}
          disabled={!drives || bar?.canGoForward !== true}
          onPress={() => void page.goForward()}
        />
        <View style={{ flexGrow: 1, flexShrink: 1 }}>
          {yours ? (
            <Button
              label={t("browser.handBack")}
              disabled={!ready}
              onPress={() => void page.handBack()}
            />
          ) : (
            <Button
              kind="main"
              icon={Hand}
              label={t("browser.takeControl")}
              disabled={!ready || locked !== null || drawn === undefined}
              onPress={() => void page.takeControl()}
            />
          )}
        </View>
      </View>
    </View>
  );
}
