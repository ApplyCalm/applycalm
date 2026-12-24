import type { LucideIcon } from "lucide-react-native";
import { type ReactNode, useEffect } from "react";
import { AccessibilityInfo, View } from "react-native";
import { SPACE } from "../theme/tokens.ts";
import type { Colours } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import { Words } from "./Words.tsx";

interface NoticeProps {
  readonly icon: LucideIcon;
  readonly tone: keyof Colours;
  readonly title: string;
  readonly help: string;
  /** What the person can do about it. */
  readonly children?: ReactNode;
}

/** What happened, in a line, why and what to do next. A screen reader hears it as it comes. */
export function Notice({ icon, tone, title, help, children }: NoticeProps) {
  useEffect(() => AccessibilityInfo.announceForAccessibility(`${title}. ${help}`), [title, help]);
  return (
    <View style={{ gap: SPACE.l }}>
      <Icon icon={icon} tone={tone} size="large" />
      <View style={{ gap: SPACE.s }}>
        <Words size="title" weight="medium" heading>
          {title}
        </Words>
        <Words tone="inkMuted">{help}</Words>
      </View>
      {children === undefined ? null : (
        <View style={{ gap: SPACE.m, paddingTop: SPACE.s }}>{children}</View>
      )}
    </View>
  );
}
