import { needLines } from "@applycalm/core/phone-link/need-lines";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import X from "lucide-react-native/icons/x";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AccessibilityInfo, Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "../parts/Icon.tsx";
import { IconButton } from "../parts/IconButton.tsx";
import { Initial } from "../parts/Initial.tsx";
import { Marked } from "../parts/Marked.tsx";
import { Spinner } from "../parts/Spinner.tsx";
import { useScreenReader } from "../parts/use-screen-reader.ts";
import { Words } from "../parts/Words.tsx";
import { cardLanding, newNeeds } from "../phone.ts";
import { useBeside, useColours } from "../theme/look.tsx";
import { CORNER, HAIRLINE, MOST, ROW_PRESSED, SPACE, TOUCH, WIDEST } from "../theme/tokens.ts";
import { useNewNeeds } from "../use.ts";
import type { Need } from "@applycalm/core/phone-side/needs";
import { needMark, needWords } from "./need-words.ts";

interface SaysProps {
  readonly need: Need;
  /** The company, or that nobody knows it yet. */
  readonly company: string;
  readonly more: string | undefined;
}

/** The lines of a row of Needs you, each cut at its end so that the page under them stays in view. */
function Says({ need, company, more }: SaysProps) {
  const { t } = useTranslation();
  const line = { numberOfLines: 1, maxFontSizeMultiplier: MOST.bar } as const;
  return (
    <View style={{ gap: SPACE.xs }}>
      <View>
        <Words weight="strong" {...line}>
          {company}
        </Words>
        {need.role === null ? null : (
          <Words size="small" tone="inkMuted" {...line}>
            {need.role}
          </Words>
        )}
      </View>
      {needLines(need).map((of) => (
        <Marked key={of} {...needMark(of)} text={needWords(t, of)} state most={MOST.bar} />
      ))}
      {more === undefined ? null : (
        <Words size="small" tone="inkMuted" maxFontSizeMultiplier={MOST.bar}>
          {more}
        </Words>
      )}
    </View>
  );
}

/** Has a screen reader say `spoken` of the need named `id`, and holds the presses as it comes. */
function useArrives(id: string | undefined, spoken: string): void {
  const reader = useScreenReader();
  useEffect(() => (reader ? newNeeds.hold() : undefined), [reader]);
  useEffect(() => {
    // An iPhone has no live region, so the app tells VoiceOver itself.
    if (id !== undefined && Platform.OS === "ios")
      AccessibilityInfo.announceForAccessibilityWithOptions(spoken, { queue: true });
  }, [id, spoken]);
  // It comes over the way back, so a press that was meant for that opens nothing.
  useEffect(() => {
    if (id !== undefined) cardLanding.landed();
  }, [id]);
}

interface OverProps {
  /** It went a moment ago, so what is under it takes no press that was meant for it. */
  readonly left: boolean;
  readonly children?: ReactNode;
}

const always = () => true;

/** Keeps the screen under the card as it is until the application opens. The X still closes it. */
function Waits() {
  return (
    <View
      onStartShouldSetResponderCapture={always}
      style={{ position: "absolute", top: 0, bottom: 0, start: 0, end: 0 }}
    />
  );
}

/** A card at the top edge, over the bar of the screen the person is at. */
function Over({ left, children }: OverProps) {
  const colours = useColours();
  const { top } = useSafeAreaInsets();
  const [height, setHeight] = useState(0);
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        top,
        start: SPACE.s,
        end: SPACE.s,
        alignItems: "center",
      }}
    >
      <View
        onLayout={({ nativeEvent }) => {
          if (!left) setHeight(nativeEvent.layout.height);
        }}
        onStartShouldSetResponderCapture={left ? always : cardLanding.holds}
        style={[
          { width: "100%", maxWidth: WIDEST },
          left
            ? { height }
            : {
                overflow: "hidden",
                borderWidth: HAIRLINE,
                borderColor: colours.lineStrong,
                borderRadius: CORNER.card,
                backgroundColor: colours.raised,
              },
        ]}
      >
        {children}
      </View>
    </View>
  );
}

interface CardProps extends SaysProps {
  readonly spoken: string;
  /** The person pressed it, and what they typed on the page under it is still on its way. */
  readonly opening: boolean;
  readonly onOpen: () => void;
}

/** What opens the application, with its arrow under the X. */
function Opens({ need, company, more, spoken, opening, onOpen }: CardProps) {
  const colours = useColours();
  // Large text takes the whole width.
  const beside = useBeside() === "row";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityLiveRegion="polite"
      accessibilityState={{ busy: opening }}
      disabled={opening}
      onPress={onOpen}
      style={({ pressed }) => ({
        flexDirection: "row",
        gap: SPACE.m,
        paddingStart: SPACE.m,
        backgroundColor: pressed ? colours[ROW_PRESSED] : undefined,
      })}
    >
      {beside ? (
        <View style={{ paddingVertical: SPACE.m }}>
          <Initial company={need.company} />
        </View>
      ) : null}
      <View style={{ flexGrow: 1, flexShrink: 1, paddingVertical: SPACE.m }}>
        <Says {...{ need, company, more }} />
      </View>
      <View
        style={{ width: TOUCH, paddingTop: TOUCH, alignItems: "center", justifyContent: "center" }}
      >
        {opening ? <Spinner /> : <Icon icon={ChevronRight} pointing grows={false} />}
      </View>
    </Pressable>
  );
}

/** Tells the person on another screen that an application began to wait for them. A press opens it. */
export function NewNeed({ onOpen }: { readonly onOpen: (application: string) => Promise<void> }) {
  const { t } = useTranslation();
  const { shown, left } = useNewNeeds();
  const [opening, setOpening] = useState<string>();
  const [need, ...others] = shown;
  const many = others.length;
  const company = need?.company ?? t("needs.newApplication");
  const more = many === 0 ? undefined : t("needs.more", { count: many, n: String(many) });
  const lines = need === undefined ? [] : needLines(need).map((line) => needWords(t, line));
  const spoken = [company, need?.role, ...lines, more].filter((line) => line).join(". ");
  const id = need && `${need.application} ${need.key}`;
  useArrives(id, spoken);
  if (need === undefined) return left ? <Over left /> : null;
  const opens = async () => {
    setOpening(id);
    await onOpen(need.application);
    setOpening((now) => (now === id ? undefined : now));
  };
  return (
    <>
      {opening === id ? <Waits /> : null}
      <Over left={false}>
        {/* A press that began on one of them opens no other that took its place. */}
        <Opens
          key={id}
          {...{ need, company, more, spoken }}
          opening={opening === id}
          onOpen={() => void opens()}
        />
        <View style={{ position: "absolute", top: 0, end: 0 }}>
          <IconButton icon={X} label={t("action.close")} onPress={newNeeds.close} />
        </View>
      </Over>
    </>
  );
}
