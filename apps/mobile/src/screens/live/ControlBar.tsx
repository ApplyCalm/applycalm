import ArrowLeft from "lucide-react-native/icons/arrow-left";
import ArrowRight from "lucide-react-native/icons/arrow-right";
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
import { AskSite, type SiteAsk } from "./AskSite.tsx";
import { KeyBar } from "./KeyBar.tsx";
import { lineLooks } from "./line-words.ts";

interface ToldProps {
  readonly line: Line | undefined;
  /** The most room it ever needed, and what takes in how much it has now. */
  readonly most: number;
  readonly onHeight: (height: number) => void;
}

/** Room for the most it ever needed, as the page changes size with it, and none before it says a thing. */
function Told({ line, most, onHeight }: ToldProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const row =
    Math.round(SIZE.small * LINE_HEIGHT[language]) * Math.min(PixelRatio.getFontScale(), MOST.bar);
  // A phone draws a line a part of a point higher than it is, and that must not move the page.
  const room = line === undefined ? 0 : Math.ceil(row) + 1;
  const look = line === undefined ? undefined : lineLooks(t)[line];
  if (look === undefined && most === 0) return null;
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
  /** Whether the connection is gone for longer than a moment, so no button here could do a thing. */
  readonly closed: boolean;
  /** The site card's question, while the page before the person is of that site. */
  readonly ask: SiteAsk | undefined;
  /** Whether the keyboard stands under it. */
  readonly raised: boolean;
  /** Asks about the form the page tried to send, while one waits. */
  readonly onSend: (() => void) | undefined;
}

/**
 * Who drives, and the buttons that change it or move the page. While the person types, the page has
 * that room, and the keys their keyboard lacks stand here. Without a connection it is left out.
 */
export function ControlBar(props: ControlBarProps) {
  const { page, shown, line, ready, closed, ask, raised, onSend } = props;
  const colours = useColours();
  const { bottom } = useSafeAreaInsets();
  const { typing } = shown;
  // It is kept here, as the line itself goes while the person types.
  const [most, setMost] = useState(0);
  const onHeight = (height: number) => setMost((before) => Math.max(before, height));
  if (closed && line === undefined) return null;
  return (
    <View
      style={{
        gap: SPACE.s,
        paddingTop: SPACE.s,
        paddingBottom: (raised ? 0 : bottom) + SPACE.s,
        paddingHorizontal: SPACE.l,
        borderTopWidth: HAIRLINE,
        borderTopColor: colours.line,
        backgroundColor: colours.sunken,
      }}
    >
      {typing === undefined ? (
        <>
          <Told {...{ line, most, onHeight }} />
          {onSend === undefined || !shown.yours ? null : <SendIt ready={ready} onSend={onSend} />}
          {ask === undefined || closed ? null : <AskSite {...ask} />}
          {shown.locked === "ownSetup" || closed ? null : (
            <Buttons {...{ page, shown, ready }} second={ask !== undefined} />
          )}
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
      label={t("feed.sendIt")}
      disabled={!ready}
      maxFontSizeMultiplier={MOST.bar}
      onPress={onSend}
    />
  );
}

interface ButtonsProps extends Pick<ControlBarProps, "page" | "shown" | "ready"> {
  /** Whether another button is the main one. */
  readonly second: boolean;
}

/** Take control, or for whoever has it Hand back, after the arrows once the page can go anywhere. */
function Buttons({ page, shown, ready, second }: ButtonsProps) {
  const { t } = useTranslation();
  const { yours, locked, bar, drawn } = shown;
  // Both stand from the first page to go to, so a second press on one never meets another button.
  const moves = bar !== undefined && (bar.canGoBack || bar.canGoForward);
  if (!yours)
    return (
      <Button
        kind={second ? "text" : "main"}
        label={t("browser.takeControl")}
        disabled={!ready || locked !== null || drawn === undefined}
        maxFontSizeMultiplier={MOST.bar}
        onPress={() => void page.takeControl()}
      />
    );
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE.s,
        // The arrow lines up with the line above it, and its button reaches past the edge.
        marginStart: moves ? -(TOUCH - ICON.alone) / 2 : 0,
      }}
    >
      {moves ? (
        <>
          <IconButton
            icon={ArrowLeft}
            pointing
            label={t("browser.back")}
            disabled={!ready || !bar.canGoBack}
            onPress={() => void page.goBack()}
          />
          <IconButton
            icon={ArrowRight}
            pointing
            label={t("browser.forward")}
            disabled={!ready || !bar.canGoForward}
            onPress={() => void page.goForward()}
          />
        </>
      ) : null}
      <View style={{ flexGrow: 1, flexShrink: 1 }}>
        <Button
          // Beside the two answers a grey button would look like the no.
          kind={second ? "text" : "plain"}
          label={t("browser.handBack")}
          disabled={!ready}
          maxFontSizeMultiplier={MOST.bar}
          onPress={() => void page.handBack()}
        />
      </View>
    </View>
  );
}
