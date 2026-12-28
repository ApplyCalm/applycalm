import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { NeedsYou } from "@applycalm/core/phone-link/messages";
import SearchCheck from "lucide-react-native/icons/search-check";
import { useTranslation } from "react-i18next";
import { joined } from "../../isolated.ts";
import { Card } from "../../parts/Card.tsx";
import { AFTER_SQUARE, LinkRow, Square } from "../../parts/LinkRow.tsx";
import type { Screens } from "../../screens.ts";
import { useLanguage } from "../../theme/look.tsx";
import { useDayNow } from "../../use.ts";
import { lookedWords } from "./look-words.ts";

interface NewJobsProps {
  readonly fresh: NonNullable<NeedsYou["newJobs"]>["fresh"];
}

/** The searches with jobs the person has not seen, and the way to all of them. */
export function NewJobs({ fresh }: NewJobsProps) {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  const now = { now: useDayNow(), language: useLanguage() };
  const mark = <Square icon={SearchCheck} colour="amber" />;
  return (
    <Card
      title={fresh.length === 0 ? t("findJobs.title") : t("finds.newJobs")}
      inset={AFTER_SQUARE}
    >
      {fresh.map(({ search, name, count, lookedAt }) => (
        <LinkRow
          key={search}
          strong
          mark={mark}
          label={name}
          note={joined(
            [t("findAgain.waiting", { count, n: String(count) }), lookedWords(t, lookedAt, now)],
            now.language,
          )}
          onPress={() => navigation.navigate("foundJobs", { search })}
        />
      ))}
      <LinkRow
        strong={fresh.length === 0}
        mark={fresh.length === 0 ? mark : undefined}
        label={t("finds.all")}
        note={fresh.length === 0 ? t("finds.allHelp") : undefined}
        onPress={() => navigation.navigate("searches")}
      />
    </Card>
  );
}
