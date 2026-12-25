import BriefcaseBusiness from "lucide-react-native/icons/briefcase-business";
import { View } from "react-native";
import { companyColour, initialOf } from "../company-colour.ts";
import { faceLanguage } from "../languages.ts";
import { CORNER, MOST, SIDE, TILE } from "../theme/tokens.ts";
import { Tile, useTileSide } from "./Tile.tsx";
import { Words } from "./Words.tsx";

interface InitialProps {
  readonly company: string | null;
  /** Larger, at the top of the application's own page. */
  readonly large?: boolean;
}

/** An Arabic letter hangs lower than a Latin one, so it is lifted to the middle of its square. */
const LIFT = { en: 0, ar: -3 } as const;

/** The company's initial on its own colour, or a briefcase while the company is not known. */
export function Initial({ company, large = false }: InitialProps) {
  const side = useTileSide(large ? SIDE.head : SIDE.tile);
  if (company === null) return <Tile icon={BriefcaseBusiness} large={large} />;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        alignSelf: "flex-start",
        minWidth: side,
        minHeight: side,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: large ? CORNER.head : CORNER.tile,
        backgroundColor: TILE[companyColour(company)],
      }}
    >
      <View style={{ transform: [{ translateY: LIFT[faceLanguage(company, "en")] }] }}>
        <Words
          size={large ? "title" : "heading"}
          weight="bold"
          tone="onAction"
          maxFontSizeMultiplier={MOST.mark}
        >
          {initialOf(company)}
        </Words>
      </View>
    </View>
  );
}
