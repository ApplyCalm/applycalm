import FileText from "lucide-react-native/icons/file-text";
import { Image, View } from "react-native";
import { Icon } from "../../parts/Icon.tsx";
import { useTileSide } from "../../parts/Tile.tsx";
import { useColours } from "../../theme/look.tsx";
import { CORNER, HAIRLINE, SIDE } from "../../theme/tokens.ts";

/** The height of an A4 page over its width. */
const SHEET = 297 / 210;

/** The first page of a CV beside its name, which says the same. An icon stands there until the page
 * comes, and for a file with no picture. */
export function Cover({ jpeg }: { readonly jpeg: string | undefined }) {
  const colours = useColours();
  const width = useTileSide(SIDE.tile);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width,
        height: width * SHEET,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        borderRadius: CORNER.chip,
        borderWidth: HAIRLINE,
        borderColor: colours.line,
        backgroundColor: colours.sunken,
      }}
    >
      {jpeg === undefined ? (
        <Icon icon={FileText} />
      ) : (
        <Image
          source={{ uri: `data:image/jpeg;base64,${jpeg}` }}
          // Android would hold the whole page in memory for a picture this small.
          resizeMethod="resize"
          resizeMode="cover"
          fadeDuration={0}
          style={{ width: "100%", height: "100%" }}
        />
      )}
    </View>
  );
}
