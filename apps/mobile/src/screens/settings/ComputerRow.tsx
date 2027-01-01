import ChevronRight from "lucide-react-native/icons/chevron-right";
import Laptop from "lucide-react-native/icons/laptop";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";
import type { Connection } from "@applycalm/core/phone-side/phone-link";
import { Icon } from "../../parts/Icon.tsx";
import { Marked } from "../../parts/Marked.tsx";
import { Tile } from "../../parts/Tile.tsx";
import { Words } from "../../parts/Words.tsx";
import { useBeside, useColours } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { connectionWords } from "./connection-words.ts";

interface ComputerRowProps {
  readonly name: string | undefined;
  readonly connection: Connection;
  readonly onPress: () => void;
}

/** The computer this phone is connected to, and how that stands. A tap says more. */
export function ComputerRow({ name, connection, onPress }: ComputerRowProps) {
  const { t } = useTranslation();
  const colours = useColours();
  const beside = useBeside();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE.m,
        padding: SPACE.l,
        backgroundColor: pressed ? colours.lit : undefined,
      })}
    >
      <View style={{ flexDirection: beside, flexGrow: 1, flexShrink: 1, gap: SPACE.m }}>
        <Tile icon={Laptop} />
        <View style={{ flexGrow: 1, flexShrink: 1, gap: SPACE.xs }}>
          <Words weight="strong">{name ?? t("settings.computer")}</Words>
          <Marked {...connectionWords(t)[connection]} state />
        </View>
      </View>
      <Icon icon={ChevronRight} pointing />
    </Pressable>
  );
}
