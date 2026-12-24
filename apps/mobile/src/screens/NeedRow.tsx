import type { TFunction } from "i18next";
import type { LucideIcon } from "lucide-react-native";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import Clock from "lucide-react-native/icons/clock";
import BriefcaseBusiness from "lucide-react-native/icons/briefcase-business";
import CircleX from "lucide-react-native/icons/circle-x";
import ClipboardCheck from "lucide-react-native/icons/clipboard-check";
import Monitor from "lucide-react-native/icons/monitor";
import { useTranslation } from "react-i18next";
import { useWindowDimensions, View } from "react-native";
import { type CompanyColour, companyColour, initialOf } from "../company-colour.ts";
import { faceLanguage } from "../languages.ts";
import { Icon } from "../parts/Icon.tsx";
import { Words } from "../parts/Words.tsx";
import { useBeside, useColours } from "../theme/look.tsx";
import { type Colours, CORNER, MOST, SPACE, tint } from "../theme/tokens.ts";
import { type Need, type NeedLine, needLines } from "./need-lines.ts";

const COLOUR: Readonly<Record<CompanyColour, keyof Colours>> = {
  blue: "accountBlue",
  teal: "accountTeal",
  green: "accountGreen",
  amber: "accountAmber",
  red: "accountRed",
  pink: "accountPink",
  purple: "accountPurple",
};

/** What each thing that waits asks for, in the words of the desktop's own notices. */
const asks = (t: TFunction): Readonly<Record<NeedLine, string>> => ({
  question: t("needs.question"),
  site: t("needs.site"),
  fit: t("needs.fit"),
  cvChanges: t("needs.cvChanges"),
  helper: t("needs.helper"),
  form: t("needs.form"),
  approval: t("needs.approval"),
  ready: t("needs.ready"),
  agent: t("needs.agent"),
  failed: t("needs.failed"),
  inLine: t("needs.inLine"),
  onComputer: t("needs.onComputer"),
});

/** The desktop's icons and colours for the same states (renderer/workspace/words.ts). */
function markOf(kind: NeedLine): { readonly icon: LucideIcon; readonly tone: keyof Colours } {
  if (kind === "ready") return { icon: ClipboardCheck, tone: "ready" };
  if (kind === "failed") return { icon: CircleX, tone: "danger" };
  if (kind === "inLine") return { icon: Clock, tone: "inkMuted" };
  if (kind === "onComputer") return { icon: Monitor, tone: "inkMuted" };
  return { icon: CircleAlert, tone: "attention" };
}

/** An Arabic letter hangs lower than a Latin one, so it is lifted to the middle of its square. */
const LIFT = { en: 0, ar: -3 } as const;

/** The company's initial, or a briefcase while the company is not known. */
function Initial({ company }: { readonly company: string | null }) {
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

function Line({ icon, tone, text }: ReturnType<typeof markOf> & { readonly text: string }) {
  const beside = useBeside();
  return (
    <View style={{ flexDirection: beside, alignItems: "flex-start", gap: SPACE.s }}>
      <Icon icon={icon} tone={tone} before="small" />
      <Words size="small" fills={beside === "row"}>
        {text}
      </Words>
    </View>
  );
}

/** One application that waits: the company, the role and what it needs. It opens nothing yet. */
export function NeedRow({ need }: { readonly need: Need }) {
  const { t } = useTranslation();
  const beside = useBeside();
  return (
    <View accessible style={{ flexDirection: beside, gap: SPACE.m, padding: SPACE.l }}>
      <Initial company={need.company} />
      <View style={{ flexGrow: 1, flexShrink: 1, gap: SPACE.s }}>
        <View>
          <Words weight="medium">{need.company ?? t("needs.newApplication")}</Words>
          {need.role === null ? null : <Words tone="inkMuted">{need.role}</Words>}
        </View>
        {needLines(need).map((line) => (
          <Line key={line} {...markOf(line)} text={asks(t)[line]} />
        ))}
      </View>
    </View>
  );
}
