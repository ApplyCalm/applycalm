import { useWindowDimensions, View } from "react-native";
import { Card } from "../parts/Card.tsx";
import { useTileSide } from "../parts/Tile.tsx";
import { useBeside, useColours } from "../theme/look.tsx";
import { CORNER, LINE_HEIGHT, SIDE, SIZE, SPACE } from "../theme/tokens.ts";
import { useAfterInitial } from "./ApplicationRow.tsx";

const ROWS = ["first", "second", "third"] as const;
/** The company, the role and what waits: how wide each bar is, and the text it stands for. */
const BARS = [
  ["45%", "body"],
  ["70%", "small"],
  ["60%", "small"],
] as const;

/** The shape of a list of applications, until the computer has said which there are. */
export function LoadingRows({ label }: { readonly label: string }) {
  const colours = useColours();
  const beside = useBeside();
  const { fontScale } = useWindowDimensions();
  const bar = { borderRadius: CORNER.chip, backgroundColor: colours.lit };
  const side = useTileSide(SIDE.tile);
  // A bar is as tall as the letters and stands in a line of the text's own height.
  const line = (size: "body" | "small") => ({
    height: SIZE[size] * fontScale,
    marginVertical: (SIZE[size] * (LINE_HEIGHT.en - 1) * fontScale) / 2,
  });
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label}>
      <Card inset={useAfterInitial()}>
        {ROWS.map((row) => (
          <View key={row} style={{ flexDirection: beside, gap: SPACE.m, padding: SPACE.l }}>
            <View style={{ ...bar, borderRadius: CORNER.tile, width: side, height: side }} />
            <View style={{ flexGrow: 1 }}>
              {BARS.map(([width, size]) => (
                <View key={width} style={{ ...bar, ...line(size), width }} />
              ))}
            </View>
          </View>
        ))}
      </Card>
    </View>
  );
}
