import ArrowLeft from "lucide-react-native/icons/arrow-left";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { PixelRatio, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Line } from "@applycalm/core/phone-side/live/line";
import type { LivePage } from "@applycalm/core/phone-side/live/live-page";
import type { PageShown } from "@applycalm/core/phone-side/live/page-shown";
import { Button } from "../../parts/Button.tsx";
import { Icon } from "../../parts/Icon.tsx";
import { IconButton } from "../../parts/IconButton.tsx";
import { Said } from "../../parts/Said.tsx";
import { landing } from "../../phone.ts";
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
  /** Whether the person has the page, whose taps count on its size. */
  readonly yours: boolean;
}

/** Room for the most it ever needed, as the page changes size with it, and none before it says a
 * thing. It has room for two lines from the start for a person who taps the page. */
function Told({ line, most, onHeight, yours }: ToldProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const row =
    Math.round(SIZE.small * LINE_HEIGHT[language]) * Math.min(PixelRatio.getFontScale(), MOST.bar);
  // A phone draws lines a part of a point higher than they are, and that must not move the page.
  const room = Math.ceil(row * (yours ? 2 : line === undefined ? 0 : 1)) + 1;
  const look = line === undefined ? undefined : lineLooks(t)[line];
  if (look === undefined && most === 0 && !yours) return null;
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
          <Told {...{ line, most, onHeight }} yours={shown.yours} />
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

/** Take control, or what stands there for whoever has it. */
function Buttons({ page, shown, ready, second }: ButtonsProps) {
  const { t } = useTranslation();
  const { yours, locked, drawn } = shown;
  if (yours) return <Moves {...{ page, shown, ready, second }} />;
  return (
    <Button
      kind={second ? "text" : "main"}
      label={t("browser.takeControl")}
      disabled={!ready || locked !== null || drawn === undefined}
      maxFontSizeMultiplier={MOST.bar}
      onPress={() => void page.takeControl()}
    />
  );
}

/** Hand back, after the arrows once the page can go anywhere. */
function Moves({ page, shown: { bar }, ready, second }: ButtonsProps) {
  const { t } = useTranslation();
  // They come where Take control stood, and the second tap of a double one there does nothing.
  useEffect(() => {
    landing.landed();
    return landing.landed;
  }, []);
  const [back, forward] = [bar?.canGoBack === true, bar?.canGoForward === true];
  // Both arrows stay from the first page to go to, so a second press never meets another button.
  const [arrows, setArrows] = useState(false);
  if (!arrows && (back || forward)) setArrows(true);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE.s,
        // The arrow lines up with the line above it, and its button reaches past the edge.
        marginStart: arrows ? -(TOUCH - ICON.alone) / 2 : 0,
      }}
    >
      {arrows ? (
        <>
          <IconButton
            icon={ArrowLeft}
            pointing
            label={t("browser.back")}
            disabled={!ready || !back}
            onPress={() => void page.goBack()}
          />
          <IconButton
            icon={ArrowRight}
            pointing
            label={t("browser.forward")}
            disabled={!ready || !forward}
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
