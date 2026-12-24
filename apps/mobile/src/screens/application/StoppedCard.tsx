import CirclePause from "lucide-react-native/icons/circle-pause";
import Play from "lucide-react-native/icons/play";
import RotateCw from "lucide-react-native/icons/rotate-cw";
import Square from "lucide-react-native/icons/square";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { type Mark, Marked } from "../../parts/Marked.tsx";
import { Quoted } from "../../parts/Quoted.tsx";
import { Words } from "../../parts/Words.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { needMark } from "../need-words.ts";
import type { CardOf } from "./card.ts";
import { sendsAgain } from "./waits.ts";
import { whyWords } from "./why-words.ts";

/** The person's own Stop, Take control or work on another application is no fault. */
const BY_PERSON: readonly string[] = ["byPerson", "tookControl", "otherApplication"];
const OWN: Mark = { icon: Square, tone: "inkMuted", full: true };

/** The mark the application has in the list for the same, and a quiet one while nothing failed. */
function markOf(ended: CardOf["job"]["ended"]): Mark {
  if (ended === null) return { icon: CirclePause, tone: "inkMuted" };
  return BY_PERSON.includes(ended.reason) ? OWN : needMark("failed");
}

/** The agent stopped, or its next step has not begun: why, what it said, and Try again. */
export function StoppedCard({ job, open, off }: CardOf) {
  const { t } = useTranslation();
  const { application, ended, retry } = job;
  const again = (searchModel: string | null) =>
    void open.press({ name: "tryJobAgain", input: { application, searchModel } });
  return (
    <Card>
      <View style={{ gap: SPACE.l, padding: SPACE.l }}>
        <Marked {...markOf(ended)} size="body" text={whyWords(t, ended?.reason ?? null)} />
        {ended?.said === undefined ? null : (
          <Quoted title={t("run.ended.agentSaid")} text={ended.said} />
        )}
        {retry === null || retry.searchModel === null ? null : (
          <Words size="small" tone="inkMuted">
            {t("run.searchRetry", { model: retry.searchModel })}
          </Words>
        )}
        {sendsAgain(job) ? (
          <Words tone="inkMuted">
            {ended === null ? t("cv.unansweredGoOn") : t("cv.unansweredTryAgain")}
          </Words>
        ) : null}
        {retry === null ? null : (
          <Button
            kind="main"
            icon={ended === null ? Play : RotateCw}
            label={ended === null ? t("run.continue") : t("run.tryAgain")}
            disabled={off}
            onPress={() => again(retry.searchModel)}
          />
        )}
      </View>
    </Card>
  );
}
