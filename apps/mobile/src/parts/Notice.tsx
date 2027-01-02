import type { LucideIcon } from "lucide-react-native";
import { type ReactNode, useEffect } from "react";
import { AccessibilityInfo, View } from "react-native";
import { useColours } from "../theme/look.tsx";
import { type Colours, SIDE, SPACE } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import { Words } from "./Words.tsx";

interface NoticeProps {
  readonly icon: LucideIcon;
  readonly tone: keyof Colours;
  readonly title: string;
  readonly help: string;
  /** `help` is a paragraph, which reads from the start edge. */
  readonly long?: boolean;
  /** What the person can do about it. */
  readonly children?: ReactNode;
}

/** What happened, in a line, why and what to do next. A screen reader hears it as it comes. */
export function Notice({ icon, tone, title, help, long = false, children }: NoticeProps) {
  const colours = useColours();
  useEffect(() => AccessibilityInfo.announceForAccessibility(`${title}. ${help}`), [title, help]);
  return (
    <View style={{ gap: SPACE.xl, paddingVertical: SPACE.xl }}>
      <View style={{ gap: SPACE.l, alignItems: "center" }}>
        <View
          style={{
            minWidth: SIDE.notice,
            minHeight: SIDE.notice,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: SIDE.notice,
            backgroundColor: colours.raised,
          }}
        >
          <Icon icon={icon} tone={tone} size="large" />
        </View>
        <View style={{ gap: SPACE.s, alignSelf: long ? "stretch" : "auto" }}>
          <Words size="title" weight="strong" heading centred>
            {title}
          </Words>
          <Words tone="inkMuted" centred={!long}>
            {help}
          </Words>
        </View>
      </View>
      {children === undefined ? null : <View style={{ gap: SPACE.m }}>{children}</View>}
    </View>
  );
}
