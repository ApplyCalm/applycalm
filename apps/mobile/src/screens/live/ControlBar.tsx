import ArrowLeft from "lucide-react-native/icons/arrow-left";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import Hand from "lucide-react-native/icons/hand";
import Send from "lucide-react-native/icons/send";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { PixelRatio, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Line } from "../../live/line.ts";
import type { LivePage } from "../../live/live-page.ts";
import type { PageShown } from "../../live/page-shown.ts";
import { Button } from "../../parts/Button.tsx";
import { Icon } from "../../parts/Icon.tsx";
import { IconButton } from "../../parts/IconButton.tsx";
import { Said } from "../../parts/Said.tsx";
import { useColours, useLanguage } from "../../theme/look.tsx";
import { HAIRLINE, ICON, LINE_HEIGHT, MOST, SIZE, SPACE, TOUCH } from "../../theme/tokens.ts";
import { KeyBar } from "./KeyBar.tsx";
import { lineLooks } from "./line-words.ts";

interface ToldProps {
  readonly line: Line | undefined;
  /** The most room it ever needed, and what takes in how much it has now. */
  readonly most: number;
  readonly onHeight: (height: number) => void;
}

/** Room for two lines, and for the most it ever needed, as the page changes size with it. */
function Told({ line, most, onHeight }: ToldProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const row =
    Math.round(SIZE.small * LINE_HEIGHT[language]) * Math.min(PixelRatio.getFontScale(), MOST.bar);
  // A phone draws two lines a part of a point higher than they are, and that must not move the page.
  const room = Math.ceil(row * 2) + 1;
  const look = line === undefined ? undefined : lineLooks(t)[line];
  return (
    <View
      onLayout={({ nativeEvent: { layout } }) => onHeight(layout.height)}
      style={{ minHeight: Math.max(room, most), justifyContent: "center" }}
    >
      {look === undefined ? null : (
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: SPACE.s }}>
          <Icon icon={look.icon} tone={look.tone} before="small" maxFontSizeMultiplier={MOST.bar} />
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
  /** Whether the keyboard stands under it. */
  readonly raised: boolean;
  /** Asks about the form the page tried to send, while one waits. */
  readonly onSend: (() => void) | undefined;
}

/** Who drives, and the buttons that change it or move the page. While the person types, the page has
 * that room, and the keys their keyboard lacks stand here. */
export function ControlBar({ page, shown, line, ready, raised, onSend }: ControlBarProps) {
  const colours = useColours();
  const { bottom } = useSafeAreaInsets();
  const { typing } = shown;
  // It is kept here, as the line itself goes while the person types.
  const [most, setMost] = useState(0);
  const onHeight = (height: number) => setMost((before) => Math.max(before, height));
  return (
    <View
      style={{
        gap: SPACE.s,
        paddingTop: SPACE.s,
        paddingBottom: (raised ? 0 : bottom) + SPACE.s,
        paddingHorizontal: SPACE.l,
        borderTopWidth: HAIRLINE,
        borderTopColor: colours.line,
        backgroundColor: colours.surface,
      }}
    >
      {typing === undefined ? (
        <>
          <Told {...{ line, most, onHeight }} />
          {onSend === undefined || !shown.yours ? null : <SendIt ready={ready} onSend={onSend} />}
          {shown.locked === "ownSetup" ? null : <Buttons {...{ page, shown, ready }} />}
        </>
      ) : (
        <KeyBar page={page} />
      )}
    </View>
  );
}

function SendIt({ ready, onSend }: { readonly ready: boolean; readonly onSend: () => void }) {
  const { t } = useTranslation();
  return (
    <Button
      kind="main"
      icon={Send}
      pointing
      label={t("feed.sendIt")}
      disabled={!ready}
      maxFontSizeMultiplier={MOST.bar}
      onPress={onSend}
    />
  );
}

function Buttons({ page, shown, ready }: Pick<ControlBarProps, "page" | "shown" | "ready">) {
  const { t } = useTranslation();
  const { yours, locked, bar, drawn } = shown;
  const drives = ready && yours;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE.s,
        // The arrow lines up with the line above it, and its button reaches past the edge.
        marginStart: -(TOUCH - ICON.alone) / 2,
      }}
    >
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
            maxFontSizeMultiplier={MOST.bar}
            onPress={() => void page.handBack()}
          />
        ) : (
          <Button
            kind="main"
            icon={Hand}
            label={t("browser.takeControl")}
            disabled={!ready || locked !== null || drawn === undefined}
            maxFontSizeMultiplier={MOST.bar}
            onPress={() => void page.takeControl()}
          />
        )}
      </View>
    </View>
  );
}
