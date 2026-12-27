import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";
import { joined } from "../../isolated.ts";
import type { ListedCv } from "../../jobs/cv-list.ts";
import { nameOfLanguage } from "../../language-names.ts";
import { Icon } from "../../parts/Icon.tsx";
import { Words } from "../../parts/Words.tsx";
import type { Screens } from "../../screens.ts";
import { useBeside, useColours, useLanguage } from "../../theme/look.tsx";
import { ROW_PRESSED, SPACE } from "../../theme/tokens.ts";
import { useDayNow } from "../../use.ts";
import { Cover } from "./Cover.tsx";
import { lastUsed } from "./last-used.ts";

interface CvRowProps {
  readonly cv: ListedCv;
  readonly jpeg: string | undefined;
}

/** One CV in the list: its first page, its name, its language and title, and its last use. */
export function CvRow({ cv, jpeg }: CvRowProps) {
  const { id, name, language: code, title, lastUsedAt, sendsOwn } = cv;
  const { t } = useTranslation();
  const language = useLanguage();
  const colours = useColours();
  const beside = useBeside();
  const now = useDayNow();
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  const about = [nameOfLanguage(code, language) ?? code, ...(title === "" ? [] : [title])];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => navigation.navigate("cv", { id })}
      style={({ pressed }) => ({
        flexDirection: "row",
        gap: SPACE.m,
        padding: SPACE.l,
        backgroundColor: pressed ? colours[ROW_PRESSED] : undefined,
      })}
    >
      <View style={{ flexDirection: beside, flexGrow: 1, flexShrink: 1, gap: SPACE.m }}>
        <Cover jpeg={jpeg} />
        <View style={{ flexGrow: 1, flexShrink: 1, gap: SPACE.xs, justifyContent: "center" }}>
          <Words weight="strong">{name}</Words>
          <Words size="small" tone="inkMuted">
            {joined(about, language)}
          </Words>
          <Words size="small" tone="inkMuted">
            {lastUsed(t, { at: lastUsedAt, now, language })}
          </Words>
          {sendsOwn === true ? (
            <Words size="small" tone="inkMuted">
              {t("cvs.sendsOwn")}
            </Words>
          ) : null}
        </View>
      </View>
      <View style={{ justifyContent: "center" }}>
        <Icon icon={ChevronRight} pointing />
      </View>
    </Pressable>
  );
}
