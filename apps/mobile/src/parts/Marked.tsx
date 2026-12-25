import type { LucideIcon } from "lucide-react-native";
import { View } from "react-native";
import { useBeside } from "../theme/look.tsx";
import { type Colours, SPACE } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import { Words } from "./Words.tsx";

export interface Mark {
  readonly icon: LucideIcon;
  readonly tone: keyof Colours;
  readonly full?: boolean;
}

interface MarkedProps extends Mark {
  readonly text: string;
  readonly size?: "small" | "body";
  /** How something stands, which its words say in the icon's colour and in a strong weight. */
  readonly state?: boolean;
}

/** A line behind the icon that says the same. */
export function Marked(props: MarkedProps) {
  const { icon, tone, full = false, text, size = "small", state = false } = props;
  const beside = useBeside();
  return (
    <View style={{ flexDirection: beside, alignItems: "flex-start", gap: SPACE.s }}>
      <Icon {...{ icon, tone, full }} before={beside === "row" ? size : undefined} />
      <Words
        size={size}
        fills={beside === "row"}
        {...(state ? { tone, weight: "strong" as const } : {})}
      >
        {text}
      </Words>
    </View>
  );
}
