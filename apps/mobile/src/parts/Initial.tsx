import BriefcaseBusiness from "lucide-react-native/icons/briefcase-business";
import { useWindowDimensions, View } from "react-native";
import { type CompanyColour, companyColour, initialOf } from "../company-colour.ts";
import { faceLanguage } from "../languages.ts";
import { useColours } from "../theme/look.tsx";
import { type Colours, CORNER, MOST, SPACE, tint } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import { Words } from "./Words.tsx";

const COLOUR: Readonly<Record<CompanyColour, keyof Colours>> = {
  blue: "accountBlue",
  teal: "accountTeal",
  green: "accountGreen",
  amber: "accountAmber",
  red: "accountRed",
  pink: "accountPink",
  purple: "accountPurple",
};

/** An Arabic letter hangs lower than a Latin one, so it is lifted to the middle of its square. */
const LIFT = { en: 0, ar: -3 } as const;

/** The company's initial, or a briefcase while the company is not known. */
export function Initial({ company }: { readonly company: string | null }) {
  const colours = useColours();
  const tone = company === null ? "inkMuted" : COLOUR[companyColour(company)];
  const side = SPACE.xxl * Math.max(1, Math.min(useWindowDimensions().fontScale, MOST.mark));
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
        borderRadius: CORNER.control,
        backgroundColor: tint(colours[tone]),
      }}
    >
      {company === null ? (
        <Icon icon={BriefcaseBusiness} />
      ) : (
        <View style={{ transform: [{ translateY: LIFT[faceLanguage(company, "en")] }] }}>
          <Words weight="medium" tone={tone} maxFontSizeMultiplier={MOST.mark}>
            {initialOf(company)}
          </Words>
        </View>
      )}
    </View>
  );
}
