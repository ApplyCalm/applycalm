import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleStop from "lucide-react-native/icons/circle-stop";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";
import type { ListedLook } from "../../finds/look-list.ts";
import { directionOf } from "../../languages.ts";
import { Icon } from "../../parts/Icon.tsx";
import { type Mark, Marked } from "../../parts/Marked.tsx";
import { Spinner } from "../../parts/Spinner.tsx";
import { Words } from "../../parts/Words.tsx";
import { useColours, useDirection, useLanguage } from "../../theme/look.tsx";
import { SPACE, TOUCH } from "../../theme/tokens.ts";
import { useDayNow } from "../../use.ts";
import { rowLooked, rowStands, type Standing } from "./look-words.ts";

const MARKS: Readonly<Record<Exclude<Standing["how"], "works">, Mark>> = {
  needsYou: { icon: CircleAlert, tone: "attention" },
  cut: { icon: CircleStop, tone: "inkMuted" },
};

/** That the search works, waits for the person or stopped early. */
function Stands({ how, text }: Standing) {
  if (how !== "works") return <Marked {...MARKS[how]} {...{ text }} state />;
  return (
    <View style={{ flexDirection: "row", gap: SPACE.s }}>
      <Spinner before="small" />
      <Words size="small" weight="strong" tone="progress" fills>
        {text}
      </Words>
    </View>
  );
}

interface LookRowProps {
  readonly look: ListedLook;
  readonly onOpen: () => void;
}

/** One search: its name, its new jobs, what it does and when it was looked at. */
export function LookRow({ look, onOpen }: LookRowProps) {
  const { t } = useTranslation();
  const colours = useColours();
  const now = { now: useDayNow(), language: useLanguage() };
  const direction = directionOf(look.name, useDirection());
  const { jobs, fresh } = look;
  const stands = rowStands(t, look);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onOpen}
      style={({ pressed }) => ({
        minHeight: TOUCH,
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE.m,
        padding: SPACE.l,
        backgroundColor: pressed ? colours.lit : undefined,
      })}
    >
      <View style={{ flexGrow: 1, flexShrink: 1, gap: SPACE.xs }}>
        <View style={{ direction }}>
          <Words weight="strong">{look.name}</Words>
        </View>
        {jobs === 0 ? null : (
          <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: SPACE.m }}>
            {fresh === 0 ? null : (
              <Words size="small" weight="strong" tone="link">
                {t("findAgain.waiting", { count: fresh, n: String(fresh) })}
              </Words>
            )}
            <Words size="small" tone="inkMuted">
              {t("findJobs.jobs", { count: jobs, n: String(jobs) })}
            </Words>
          </View>
        )}
        {stands === undefined ? null : <Stands {...stands} />}
        <Words size="small" tone="inkMuted">
          {rowLooked(t, look, now)}
        </Words>
      </View>
      <Icon icon={ChevronRight} pointing />
    </Pressable>
  );
}
