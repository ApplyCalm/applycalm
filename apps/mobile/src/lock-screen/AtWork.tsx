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
  /** Whether the phone's own language is read from right to left, so the system turns the place
   * beside the camera around. The app can speak another one. */
  readonly turned: boolean;
}

/** What ApplyCalm's own server leaves of one as it takes it off, which the system can still draw. */
type Ended = { readonly [part in keyof Drawn]?: undefined };

type Edge = Parameters<typeof padding>[0];

/**
 * It runs in a part of the app of its own, which gets this one function and nothing around it. So
 * every value it needs is inside it or in `content`. It cannot turn its lines around by itself.
 */
function AtWork(content: Drawn | Ended, { isStale = false }: LiveActivityEnvironment) {
  "widget";
  if (content.rows === undefined) return { banner: <Spacer /> };
  const { heading, count, needs, opens, rows, more, opened, old, fromRight, space } = content;
  const quiet = foregroundStyle({ type: "hierarchical", style: "secondary" });
  const aged = isStale ? [quiet] : [];
  const tone = (waits: boolean) =>
    isStale ? quiet : foregroundStyle(content.colours[waits ? "needs" : "works"]);
  const small = font({ textStyle: "footnote" });
  const large = font({ textStyle: "headline" });
  // The app's own mark says whose status it is (widget-mark.ts). It takes its size from around it.
  const box = [frame({ width: 20, height: 20 }), accessibilityElement("ignore")];
  const mark = (...says: readonly ReturnType<typeof accessibilityLabel>[]) => (
    <HStack modifiers={[...box, ...says]}>
      <Image assetName="Mark" modifiers={[resizable()]} />
    </HStack>
  );
  const sum = <Text modifiers={[tone(needs), needs ? large : small]}>{count}</Text>;
  // Work and a wait must differ without colour. A briefcase beside the count pushes the phone's
  // cellular sign away, and one higher over it loses a corner to the round end of its place.
  const low = padding({ top: 2, bottom: -2 });
  const bag = [font({ size: 8 }), tone(false), low, accessibilityHidden()];
  const work = <Image systemName="briefcase.fill" modifiers={bag} />;
  // A phone that turns the place beside the camera around leaves no margin at its outer ends.
  const end = content.turned ? space.s : 0;
  const line = (address: string, ...parts: readonly ReactElement[]) => (
    <Link destination={address} modifiers={[buttonStyle("plain")]}>
      <HStack spacing={space.s}>{fromRight ? parts.toReversed() : parts}</HStack>
    </Link>
  );
  const title = <Text modifiers={[large, lineLimit(1), ...aged]}>{heading}</Text>;
  const top = line(opens, mark(accessibilityHidden()), title, <Spacer />);
  const list = rows.map(({ address, name, says, needs: waits }) => {
    const who = [small, lineLimit(1), layoutPriority(1), ...aged];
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
  const stack = (edge: Edge, lines: readonly ReactElement[], gap = space.s) => (
    <VStack spacing={gap} modifiers={[padding(edge)]}>
      {lines}
    </VStack>
  );
  // The round corners of the opened place beside the camera cut what stands at its edge.
  const edge = { horizontal: space.s, bottom: space.s };
  return {
    banner: stack({ all: space.l }, [top, ...told(list, more)]),
    compactLeading: mark(accessibilityLabel(heading), padding({ trailing: end })),
    compactTrailing: stack({ leading: end }, needs ? [sum] : [work, sum], 0),
    minimal: mark(accessibilityLabel(heading)),
    expandedCenter: stack({ horizontal: space.s }, [top]),
    expandedBottom: stack(edge, told(list.slice(0, opened.rows), opened.more)),
  };
}

export const atWork = createLiveActivity("AtWork", AtWork);
