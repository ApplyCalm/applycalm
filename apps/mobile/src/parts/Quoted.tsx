import { View } from "react-native";
import { directionOf } from "../languages.ts";
import { useColours, useDirection } from "../theme/look.tsx";
import { CORNER, SPACE } from "../theme/tokens.ts";
import { Outside } from "./Outside.tsx";
import { Words } from "./Words.tsx";

interface QuotedProps {
  readonly title: string;
  readonly text: string;
  /** The site whose address the text is, over it in large letters. */
  readonly site?: string;
  /** It stands on the page itself, and the others on a card. */
  readonly onPage?: boolean;
}

/** Another one's text, whole, on a ground of its own. */
export function Quoted({ title, text, site, onPage = false }: QuotedProps) {
  const colours = useColours();
  const own = directionOf(text, useDirection());
  const address = site !== undefined;
  const label = (
    <Words size="small" weight="strong" tone="inkMuted">
      {title}
    </Words>
  );
  return (
    <View style={{ gap: SPACE.xs }}>
      {onPage ? <Outside>{label}</Outside> : label}
      <View
        style={{
          gap: SPACE.xs,
          padding: SPACE.m,
          borderRadius: CORNER.control,
          backgroundColor: onPage ? colours.raised : colours.sunken,
          // The lines start at the side of their own language, and of an address at the left.
          direction: address ? "ltr" : own,
        }}
      >
        {address ? (
          <Words size="heading" weight="strong" address selectable>
            {site}
          </Words>
        ) : null}
        <Words size={address ? "small" : "body"} address={address} selectable>
          {text}
        </Words>
      </View>
    </View>
  );
}
