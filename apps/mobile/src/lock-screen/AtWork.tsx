// The status as the lock screen and the place beside the camera draw it.
import { HStack, Image, Link, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import {
  accessibilityLabel,
  buttonStyle,
  font,
  foregroundStyle,
  layoutPriority,
  lineLimit,
  padding,
} from "@expo/ui/swift-ui/modifiers";
import { createLiveActivity, type LiveActivityEnvironment } from "expo-widgets";
import type { ReactElement } from "react";
import type { ColorValue } from "react-native";
import type { Content } from "./content.ts";

/** What it draws, with the colours of what waits and of what works, and the app's own distances. */
export interface Drawn extends Content {
  readonly colours: Record<"needs" | "works", ColorValue>;
  readonly space: Record<"s" | "l", number>;
}

/**
 * It runs in a part of the app of its own, which gets this one function and nothing around it. So
 * every value it needs is inside it or in `content`. It cannot turn its lines around by itself.
 */
function AtWork(content: Drawn, { isStale = false }: LiveActivityEnvironment) {
  "widget";
  const { heading, count, needs, opens, rows, more, opened, old, fromRight } = content;
  const { colours, space } = content;
  const quiet = foregroundStyle({ type: "hierarchical", style: "secondary" });
  const tone = (waits: boolean) =>
    isStale ? quiet : foregroundStyle(waits ? colours.needs : colours.works);
  const small = font({ textStyle: "footnote" });
  const large = font({ textStyle: "headline" });
  const icon = needs ? "exclamationmark.circle.fill" : "briefcase.fill";
  // Without a text style of its own an icon has one size, also beside larger letters.
  const sign = [font({ textStyle: "title2" }), tone(needs), accessibilityLabel(heading)];
  const symbol = <Image systemName={icon} modifiers={sign} />;
  const line = (address: string, ...parts: readonly ReactElement[]) => (
    <Link destination={address} modifiers={[buttonStyle("plain")]}>
      <HStack spacing={space.s}>{fromRight ? parts.toReversed() : parts}</HStack>
    </Link>
  );
  const top = line(
    opens,
    symbol,
    <Text modifiers={[large, lineLimit(1)]}>{heading}</Text>,
    <Spacer />,
  );
  const list = rows.map(({ address, name, says, needs: waits }) => {
    const what = [small, tone(waits), lineLimit(1), layoutPriority(1)];
    const who = [small, lineLimit(1)];
    return line(
      address,
      <Text modifiers={who}>{name}</Text>,
      <Spacer />,
      <Text modifiers={what}>{says}</Text>,
    );
  });
  const note = (left?: string) => {
    const last = isStale ? old : left;
    if (last === undefined) return [];
    return [line(opens, <Text modifiers={[small, quiet]}>{last}</Text>, <Spacer />)];
  };
  const stack = (edge: Parameters<typeof padding>[0], lines: readonly ReactElement[]) => (
    <VStack spacing={space.s} modifiers={[padding(edge)]}>
      {lines}
    </VStack>
  );
  // The round corners of the opened place beside the camera cut what stands at its edge.
  const edge = { horizontal: space.s, bottom: space.s };
  return {
    banner: stack({ all: space.l }, [top, ...list, ...note(more)]),
    compactLeading: symbol,
    compactTrailing: <Text modifiers={[tone(needs), large]}>{count}</Text>,
    minimal: symbol,
    expandedCenter: stack({ horizontal: space.s }, [top]),
    expandedBottom: stack(edge, [...list.slice(0, opened.rows), ...note(opened.more)]),
  };
}

export const atWork = createLiveActivity("AtWork", AtWork);
