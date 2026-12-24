import { View } from "react-native";
import { useColours } from "../theme/look.tsx";
import { CORNER, SPACE } from "../theme/tokens.ts";
import { Words } from "./Words.tsx";

interface QuotedProps {
  readonly title: string;
  readonly text: string;
  /** The text is the address of a site. */
  readonly address?: boolean;
}

/** Another one's text, whole, on a ground of its own. */
export function Quoted({ title, text, address = false }: QuotedProps) {
  const colours = useColours();
  return (
    <View style={{ gap: SPACE.xs }}>
      <Words size="small" weight="medium" tone="inkMuted">
        {title}
      </Words>
      <View
        style={{
          padding: SPACE.m,
          borderRadius: CORNER.control,
          backgroundColor: colours.sunken,
          // Every line of a long address starts at the same side in Arabic too.
          ...(address ? { direction: "ltr" as const } : {}),
        }}
      >
        <Words size={address ? "small" : "body"} address={address} selectable>
          {text}
        </Words>
      </View>
    </View>
  );
}
