// The status as the lock screen and the place beside the camera draw it.
import { HStack, Image, Link, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import {
  accessibilityElement,
  accessibilityHidden,
  accessibilityLabel,
  buttonStyle,
  font,
  foregroundStyle,
  frame,
  layoutPriority,
  lineLimit,
  padding,
  resizable,
} from "@expo/ui/swift-ui/modifiers";
import { createLiveActivity, type LiveActivityEnvironment } from "expo-widgets";
import type { ReactElement } from "react";
import type { ColorValue } from "react-native";
import type { Content } from "@applycalm/core/phone-link/lock-screen";

/** What it draws, with the colours of what waits and of what works, and the app's own distances. */
export interface Drawn extends Content {
  readonly colours: Record<"needs" | "works", ColorValue>;
  readonly space: Record<"s" | "l", number>;
}

/** What ApplyCalm's own server leaves of one as it takes it off, which the system can still draw. */
type Ended = { readonly [part in keyof Drawn]?: undefined };

/**
 * It runs in a part of the app of its own, which gets this one function and nothing around it. So
 * every value it needs is inside it or in `content`. It cannot turn its lines around by itself.
 */
function AtWork(content: Drawn | Ended, { isStale = false }: LiveActivityEnvironment) {
  "widget";
  if (content.rows === undefined) return { banner: <Spacer /> };
  const { heading, count, needs, opens, rows, more, opened, old, fromRight, space } = content;
  const quiet = foregroundStyle({ type: "hierarchical", style: "secondary" });
  const tone = (waits: boolean) =>
    isStale ? quiet : foregroundStyle(content.colours[waits ? "needs" : "works"]);
  const small = font({ textStyle: "footnote" });
  const large = font({ textStyle: "headline" });
  // The app's own mark says whose status it is (widget-mark.ts). It takes its size from around it.
  const box = [frame({ width: 20, height: 20 }), accessibilityElement("ignore")];
  const mark = (says: ReturnType<typeof accessibilityLabel>) => (
    <HStack modifiers={[...box, says]}>
      <Image assetName="Mark" modifiers={[resizable()]} />
    </HStack>
  );
  const sum = <Text modifiers={[tone(needs), large]}>{count}</Text>;
  // The mark and the colours alone would leave work and a wait alike to some eyes.
  const work = <Image systemName="briefcase.fill" modifiers={[small, tone(false)]} />;
  const line = (address: string, ...parts: readonly ReactElement[]) => (
    <Link destination={address} modifiers={[buttonStyle("plain")]}>
      <HStack spacing={space.s}>{fromRight ? parts.toReversed() : parts}</HStack>
    </Link>
  );
  const top = line(
    opens,
    mark(accessibilityHidden()),
    <Text modifiers={[large, lineLimit(1), ...(isStale ? [quiet] : [])]}>{heading}</Text>,
    <Spacer />,
  );
  const list = rows.map(({ address, name, says, needs: waits }) => {
    const who = [small, lineLimit(1), layoutPriority(1)];
    const what = [small, tone(waits), lineLimit(1)];
    return line(
      address,
      <Text modifiers={who}>{name}</Text>,
      <Spacer />,
      says === undefined ? <Spacer /> : <Text modifiers={what}>{says}</Text>,
    );
  });
  const note = (text?: string) =>
    text === undefined
      ? []
      : [line(opens, <Text modifiers={[small, quiet]}>{text}</Text>, <Spacer />)];
  // An old one says so first, and no longer how many more there are.
  const told = (shown: readonly ReactElement[], left?: string) =>
    isStale ? [...note(old), ...shown] : [...shown, ...note(left)];
  const stack = (edge: Parameters<typeof padding>[0], lines: readonly ReactElement[]) => (
    <VStack spacing={space.s} modifiers={[padding(edge)]}>
      {lines}
    </VStack>
  );
  // The round corners of the opened place beside the camera cut what stands at its edge.
  const edge = { horizontal: space.s, bottom: space.s };
  return {
    banner: stack({ all: space.l }, [top, ...told(list, more)]),
    compactLeading: mark(accessibilityLabel(heading)),
    compactTrailing: needs ? sum : <HStack spacing={space.s}>{[work, sum]}</HStack>,
    minimal: mark(accessibilityLabel(heading)),
    expandedCenter: stack({ horizontal: space.s }, [top]),
    expandedBottom: stack(edge, told(list.slice(0, opened.rows), opened.more)),
  };
}

export const atWork = createLiveActivity("AtWork", AtWork);
