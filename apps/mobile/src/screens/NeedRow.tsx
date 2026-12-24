import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";
import type { Screens } from "../app.tsx";
import { Icon } from "../parts/Icon.tsx";
import { Initial } from "../parts/Initial.tsx";
import { Marked } from "../parts/Marked.tsx";
import { Words } from "../parts/Words.tsx";
import { useBeside, useColours } from "../theme/look.tsx";
import { SPACE } from "../theme/tokens.ts";
import { type Need, needLines } from "./need-lines.ts";
import { needMark, needWords } from "./need-words.ts";

/** One application that waits: the company, the role and what it needs. A tap opens it. */
export function NeedRow({ need }: { readonly need: Need }) {
  const { t } = useTranslation();
  const colours = useColours();
  const beside = useBeside();
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => navigation.navigate("application", { application: need.application })}
      style={({ pressed }) => ({
        flexDirection: beside,
        gap: SPACE.m,
        padding: SPACE.l,
        backgroundColor: pressed ? colours.lit : colours.raised,
      })}
    >
      <Initial company={need.company} />
      <View style={{ flexGrow: 1, flexShrink: 1, gap: SPACE.s }}>
        <View>
          <Words weight="medium">{need.company ?? t("needs.newApplication")}</Words>
          {need.role === null ? null : <Words tone="inkMuted">{need.role}</Words>}
        </View>
        {needLines(need).map((line) => (
          <Marked key={line} {...needMark(line)} text={needWords(t, line)} />
        ))}
      </View>
      {beside === "row" ? (
        <View style={{ justifyContent: "center" }}>
          <Icon icon={ChevronRight} pointing />
        </View>
      ) : null}
    </Pressable>
  );
}
