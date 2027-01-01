import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import SearchCheck from "lucide-react-native/icons/search-check";
import { CHOSEN_MAX, type PhoneLook } from "@applycalm/core/phone-link/find-jobs";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { canPress } from "../finds/open-look.ts";
import { isFree } from "../finds/ticks.ts";
import { isAtWork } from "../finds/told.ts";
import type { Connection } from "@applycalm/core/phone-side/phone-link";
import { Button } from "../parts/Button.tsx";
import { Notice } from "../parts/Notice.tsx";
import { Page } from "../parts/Page.tsx";
import { Words } from "../parts/Words.tsx";
import type { Screens } from "../screens.ts";
import { useLanguage } from "../theme/look.tsx";
import { SPACE } from "../theme/tokens.ts";
import { type LookNow, useDayNow, useLink, useLook } from "../use.ts";
import { JobGroups } from "./finds/JobGroups.tsx";
import { LookPinned } from "./finds/LookPinned.tsx";
import { Filters, LookTop } from "./finds/LookTop.tsx";
import { endedWords } from "./finds/look-words.ts";
import { LoadingRows } from "./LoadingRows.tsx";
import { SearchesTooOld } from "./Searches.tsx";
import { Away, isOutdated, OutdatedNotice } from "./Unreached.tsx";

interface NoLookProps {
  readonly now: LookNow;
  readonly away: boolean;
  readonly onBack: () => void;
}

/** Why the search does not show, or that it is on its way. */
function NoLook({ now: { trouble, open }, away, onBack }: NoLookProps) {
  const { t } = useTranslation();
  if (trouble === "gone")
    return (
      <Notice icon={SearchCheck} tone="inkMuted" title={t("finds.gone")} help={t("finds.goneHelp")}>
        <Button kind="main" label={t("finds.back")} onPress={onBack} />
      </Notice>
    );
  if (away) return <Away />;
  if (trouble === "updateComputer") return <SearchesTooOld />;
  if (trouble === undefined) return <LoadingRows label={t("finds.opening")} />;
  return (
    <Notice
      icon={CircleAlert}
      tone="danger"
      title={t("finds.notOpened")}
      help={t("finds.failedHelp")}
    >
      <Button kind="main" label={t("action.again")} onPress={open.again} />
    </Notice>
  );
}

interface PrepareProps {
  readonly count: number;
  readonly off: boolean;
  readonly onPrepare: () => void;
}

/** The way to the one yes, with how many jobs it is for. */
function Prepare({ count, off, onPrepare }: PrepareProps) {
  const { t } = useTranslation();
  const says =
    count === 0
      ? t("findJobs.look.choose", { max: String(CHOSEN_MAX) })
      : count >= CHOSEN_MAX
        ? t("findJobs.look.chosenMost", { n: String(count) })
        : undefined;
  return (
    <View style={{ gap: SPACE.s }}>
      {says === undefined ? null : (
        <Words size="small" tone="inkMuted" centred>
          {says}
        </Words>
      )}
      <Button
        kind="main"
        label={
          count === 0
            ? t("findJobs.look.prepareNone")
            : t("findJobs.look.prepare", { count, n: String(count) })
        }
        disabled={off || count === 0}
        onPress={onPrepare}
      />
    </View>
  );
}

type SearchProps = NativeStackScreenProps<Screens, "foundJobs">;

interface ShownProps extends Pick<SearchProps, "navigation"> {
  readonly search: string;
  readonly now: LookNow;
  readonly look: PhoneLook;
  readonly connection: Connection;
}

/** The search with its jobs, and the way to the one yes at the bottom edge. */
function Shown({ search, now, look, connection, navigation }: ShownProps) {
  const { t } = useTranslation();
  const { ticks, open } = now;
  const day = { now: useDayNow(), language: useLanguage() };
  // A search that says how its last work ended has said what to do next.
  const saysNoMore =
    !isAtWork(look) && look.missed.length === 0 && endedWords(t, look, day) === undefined;
  const off = !canPress(now) || connection !== "open";
  const pinned = (
    <LookPinned
      {...{ connection, open, off }}
      shown={now}
      onNeeds={() => {
        open.heard();
        navigation.popToTop();
      }}
      onSearch={(other) => navigation.push("foundJobs", { search: other })}
    />
  );
  const prepares = () => {
    open.heard();
    navigation.navigate("prepareJobs", { search });
  };
  const footer = look.jobs.some(isFree) ? (
    <Prepare count={ticks.length} off={off} onPrepare={prepares} />
  ) : undefined;
  return (
    <Page {...{ pinned, footer }} pinnedScrolls>
      <LookTop {...{ look, open, off }} onProfile={() => navigation.navigate("profile")} />
      <Filters filters={look.filters} />
      {look.jobs.length === 0 && saysNoMore ? (
        <Notice
          icon={SearchCheck}
          tone="link"
          title={t("finds.noJobs")}
          help={t("finds.noJobsHelp")}
        />
      ) : null}
      <JobGroups
        {...{ look, ticks, open, off }}
        onOpen={(application) => navigation.navigate("application", { application })}
      />
    </Page>
  );
}

/** One search for jobs: what the computer found, how each fits, and the ticks for the one yes. */
export function FoundJobs({ route, navigation }: SearchProps) {
  const { search } = route.params;
  const view = useLink();
  const connection = view.state === "paired" ? view.connection : "away";
  const now = useLook(search, true);
  const { look } = now;
  if (isOutdated(connection))
    return (
      <Page>
        <OutdatedNotice app={connection} />
      </Page>
    );
  if (look === undefined)
    return (
      <Page>
        <NoLook
          now={now}
          away={connection === "away"}
          onBack={() => navigation.popTo("searches")}
        />
      </Page>
    );
  return <Shown {...{ search, now, look, connection, navigation }} />;
}
