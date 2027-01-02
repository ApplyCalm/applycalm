import type { LucideIcon } from "lucide-react-native";
import X from "lucide-react-native/icons/x";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";
import { useBeside, useColours } from "../theme/look.tsx";
import { type Colours, HAIRLINE, ICON, SPACE, TOUCH, WIDEST } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import { Said } from "./Said.tsx";
import { Spinner } from "./Spinner.tsx";

interface BannerProps {
  /** The mark before the words, or a spinner while something is under way. */
  readonly icon?: LucideIcon;
  readonly tone?: keyof Colours;
  /** The mark is drawn full, as the sign for Stop is. */
  readonly full?: boolean;
  readonly text: string;
  /** Takes it away once the person has read it. */
  readonly onClose?: (() => void) | undefined;
  /** What the person can do about it. */
  readonly children?: ReactNode;
}

function Close({ onClose }: { readonly onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("action.close")}
      hitSlop={(TOUCH - ICON.text) / 2}
      onPress={onClose}
    >
      <Icon icon={X} before="body" />
    </Pressable>
  );
}

/** What the person has to know of the whole screen. It stays under the title bar (parts/Page.tsx). */
export function Banner(props: BannerProps) {
  const { icon, tone = "inkMuted", full = false, text, onClose, children } = props;
  const colours = useColours();
  const beside = useBeside();
  return (
    <View
      style={{
        borderBottomWidth: HAIRLINE,
        borderBottomColor: colours.line,
        // The line a scrolled page draws under the bar (Page.tsx) falls on this one.
        marginBottom: -HAIRLINE,
        backgroundColor: colours.sunken,
      }}
    >
      <View
        style={{
          width: "100%",
          maxWidth: WIDEST,
          alignSelf: "center",
          gap: SPACE.m,
          paddingHorizontal: SPACE.l,
          paddingVertical: SPACE.m,
        }}
      >
        <View style={{ flexDirection: beside, alignItems: "flex-start", gap: SPACE.m }}>
          {icon === undefined ? (
            <Spinner before="body" />
          ) : (
            <Icon {...{ icon, tone, full }} before={beside === "row" ? "body" : undefined} />
          )}
          <Said fills={beside === "row"}>{text}</Said>
          {onClose === undefined ? null : <Close onClose={onClose} />}
        </View>
        {children}
      </View>
    </View>
  );
}
