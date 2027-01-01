import type { LucideIcon } from "lucide-react-native";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import type { CompanyColour } from "../company-colour.ts";
import { useBeside, useColours } from "../theme/look.tsx";
import { CORNER, OFF, SIDE, SPACE, TILE, TOUCH } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import { Words } from "./Words.tsx";

interface LinkRowProps {
  /** What stands before the words, such as a Square or a company's initial. */
  readonly mark?: ReactNode;
  readonly label: string;
  /** What is chosen now, at the row's end, or under the words where the text is huge. */
  readonly value?: string;
  readonly note?: string | undefined;
  /** The note is the site a page is on. */
  readonly address?: boolean;
  /** The label is the name of a thing, over its note. */
  readonly strong?: boolean;
  readonly hint?: string;
  readonly disabled?: boolean;
  readonly onPress: () => void;
}

/** An icon of Settings on its own colour. */
export function Square({
  icon,
  colour,
}: {
  readonly icon: LucideIcon;
  readonly colour: CompanyColour;
}) {
  return (
    <View
      style={{
        minWidth: SIDE.square,
        minHeight: SIDE.square,
        alignSelf: "center",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: CORNER.square,
        backgroundColor: TILE[colour],
      }}
    >
      <Icon icon={icon} tone="onAction" grows={false} />
    </View>
  );
}

/** Where the lines between rows with a Square start, which is where their words do. */
export const AFTER_SQUARE = SPACE.l + SIDE.square + SPACE.m;

interface RowProps {
  readonly hint: string | undefined;
  readonly disabled: boolean;
  readonly onPress: () => void;
  readonly children: ReactNode;
}

/** A row of a card that is a button as a whole. */
export function CardRow({ hint, disabled, onPress, children }: RowProps) {
  const colours = useColours();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: TOUCH,
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE.m,
        paddingHorizontal: SPACE.l,
        paddingVertical: SPACE.m,
        backgroundColor: pressed ? colours.lit : undefined,
        opacity: disabled ? OFF : 1,
      })}
    >
      {children}
    </Pressable>
  );
}

/** A row that opens a page. */
export function LinkRow(props: LinkRowProps) {
  const { mark, label, value, note, address = false, strong = false } = props;
  const { hint, disabled = false, onPress } = props;
  const beside = useBeside() === "row";
  return (
    <CardRow hint={hint} disabled={disabled} onPress={onPress}>
      {mark}
      <View style={{ flexGrow: 1, flexShrink: 1 }}>
        <Words weight={strong ? "strong" : "regular"}>{label}</Words>
        {note === undefined ? null : (
          <Words size="small" tone="inkMuted" address={address}>
            {note}
          </Words>
        )}
        {value === undefined || beside ? null : <Words tone="inkMuted">{value}</Words>}
      </View>
      {value === undefined || !beside ? null : <Words tone="inkMuted">{value}</Words>}
      <Icon icon={ChevronRight} pointing />
    </CardRow>
  );
}
