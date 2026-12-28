import CircleAlert from "lucide-react-native/icons/circle-alert";
import Monitor from "lucide-react-native/icons/monitor";
import type { PhoneLook } from "@applycalm/core/phone-link/find-jobs";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { OpenLook } from "../../finds/open-look.ts";
import { isAtWork } from "../../finds/told.ts";
import { directionOf } from "../../languages.ts";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { Marked } from "../../parts/Marked.tsx";
import { Outside } from "../../parts/Outside.tsx";
import { Said } from "../../parts/Said.tsx";
import { SectionTitle } from "../../parts/SectionTitle.tsx";
import { Spinner } from "../../parts/Spinner.tsx";
import { Words } from "../../parts/Words.tsx";
import { useBeside, useColours, useDirection, useLanguage } from "../../theme/look.tsx";
import { SPACE, TOUCH } from "../../theme/tokens.ts";
import { useDayNow } from "../../use.ts";
import { filterWords } from "./job-words.ts";
import {
  type Ended,
  endedWords,
  lookedWords,
  missedWords,
  newsWords,
  worksWords,
} from "./look-words.ts";

interface TopProps {
  readonly look: PhoneLook;
  readonly open: OpenLook;
  readonly off: boolean;
}

/** What the computer does for the search now, with the way to stop it. */
function Working({ look, open, off }: TopProps) {
  const { t } = useTranslation();
  const beside = useBeside();
  const reads = look.now === "reading" && look.opening !== true;
  return (
    <Card>
      <View style={{ gap: SPACE.l, padding: SPACE.l }}>
        <View style={{ flexDirection: beside, gap: SPACE.m }}>
          <Spinner before="body" />
          <View style={{ flexGrow: 1, flexShrink: 1, gap: SPACE.xs }}>
            <Said weight="strong" tone="progress">
              {worksWords(t, look)}
            </Said>
            {reads ? (
              <Words size="small">{t("finds.soFar", { n: String(look.found) })}</Words>
            ) : null}
            <Words size="small" tone="inkMuted">
              {[t("finds.goesOn"), ...(reads ? [t("finds.pageThere")] : [])].join(" ")}
            </Words>
          </View>
        </View>
        <Button
          label={t("findJobs.look.stop")}
          disabled={off}
          onPress={() => void open.press({ kind: "stop" })}
        />
      </View>
    </Card>
  );
}

/** How the last work ended, where the person has to know, and whether they go on at the computer. */
function Outcome({ title, help, there }: Ended) {
  return (
    <Card>
      <View style={{ gap: SPACE.s, padding: SPACE.l }}>
        <Marked icon={CircleAlert} tone="attention" size="body" text={title} state />
        {help === undefined ? null : there === true ? (
          <Marked icon={Monitor} tone="inkMuted" size="body" text={help} />
        ) : (
          <Words>{help}</Words>
        )}
      </View>
    </Card>
  );
}

/** The pages that could not be read, each with why. All of them are the computer's to see to. */
function Missed({ missed }: Pick<PhoneLook, "missed">) {
  const { t } = useTranslation();
  const own = useDirection();
  if (missed.length === 0) return null;
  return (
    <Card title={t("findAgain.unread", { count: missed.length, n: String(missed.length) })}>
      {missed.map(({ title, site, why }) => (
        <View key={`${site} ${title}`} style={{ gap: SPACE.xs, padding: SPACE.l }}>
          <View style={{ direction: directionOf(title, own) }}>
            <Words weight="strong">{title === "" ? site : title}</Words>
          </View>
          <Words size="small" tone="inkMuted" address>
            {site}
          </Words>
          <Marked icon={Monitor} tone="inkMuted" text={missedWords(t, why)} />
        </View>
      ))}
    </Card>
  );
}

/** What the list is sorted by, which the person changes on the computer. */
export function Filters({ filters }: Pick<PhoneLook, "filters">) {
  const { t } = useTranslation();
  const colours = useColours();
  if (filters.length === 0) return null;
  return (
    <View style={{ gap: SPACE.s }}>
      <SectionTitle>{t("finds.filters")}</SectionTitle>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE.s }}>
        {filters.map((filter) => {
          const words = filterWords(t, filter);
          return (
            <View
              key={words}
              style={{
                paddingHorizontal: SPACE.m,
                paddingVertical: SPACE.s,
                borderRadius: TOUCH,
                backgroundColor: colours.lit,
              }}
            >
              <Words size="small" weight="medium">
                {words}
              </Words>
            </View>
          );
        })}
      </View>
      <Outside>
        <Words size="meta" tone="inkMuted">
          {t("finds.filtersThere")}
        </Words>
      </Outside>
    </View>
  );
}

/** The name of the search, when it was looked at, what it does or how that ended, and Look again. */
export function LookTop({ look, open, off }: TopProps) {
  const { t } = useTranslation();
  const now = { now: useDayNow(), language: useLanguage() };
  const working = isAtWork(look);
  const ended = endedWords(t, look, now);
  const news = newsWords(t, look);
  const remaining = working ? 0 : (look.round?.remaining ?? 0);
  return (
    <>
      <Outside>
        <View style={{ direction: directionOf(look.name, useDirection()) }}>
          <Words size="title" weight="bold" heading>
            {look.name}
          </Words>
        </View>
        {working ? null : (
          <Words size="small" tone="inkMuted">
            {lookedWords(t, look.lookedAt, now)}
          </Words>
        )}
        {news === undefined ? null : <Said weight="strong">{news}</Said>}
        {remaining === 0 || (look.of ?? 0) < 2 ? null : (
          <Words size="small" tone="inkMuted">
            {t("findAgain.remaining", { count: remaining, n: String(remaining) })}
          </Words>
        )}
      </Outside>
      {working ? <Working {...{ look, open, off }} /> : null}
      {ended === undefined ? null : <Outcome {...ended} />}
      {working || !look.again ? null : (
        <Button
          label={t("findAgain.press")}
          disabled={off}
          onPress={() => void open.press({ kind: "again" })}
        />
      )}
      {working ? null : <Missed missed={look.missed} />}
    </>
  );
}
