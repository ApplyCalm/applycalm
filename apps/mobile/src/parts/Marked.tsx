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
}

/** A line behind the icon that says the same. */
export function Marked({ icon, tone, full = false, text, size = "small" }: MarkedProps) {
  const beside = useBeside();
  return (
    <View style={{ flexDirection: beside, alignItems: "flex-start", gap: SPACE.s }}>
      <Icon {...{ icon, tone, full }} before={size} />
      <Words size={size} fills={beside === "row"}>
        {text}
      </Words>
    </View>
  );
}
