// The one yes to every ticked job, as the desktop's dialog asks it (screen 3 of the approved design):
// which CV goes with each, whether the agent adjusts it, going on after a limit, and who gets what.
import { useIsFocused } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { PhoneFound, PhoneLook } from "@applycalm/core/phone-link/find-jobs";
import type { TFunction } from "i18next";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import FileText from "lucide-react-native/icons/file-text";
import SearchCheck from "lucide-react-native/icons/search-check";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { jobCvs, type Picks } from "../finds/cvs-of-jobs.ts";
import { canPress } from "../finds/open-look.ts";
import type { ListedCv } from "../jobs/cv-list.ts";
import type { Connection } from "@applycalm/core/phone-side/phone-link";
import { Button } from "../parts/Button.tsx";
import { Card } from "../parts/Card.tsx";
import { Notice } from "../parts/Notice.tsx";
import { Option } from "../parts/Option.tsx";
import { Outside } from "../parts/Outside.tsx";
import { Page } from "../parts/Page.tsx";
import { Said } from "../parts/Said.tsx";
import { Toggle } from "../parts/Toggle.tsx";
import { Words } from "../parts/Words.tsx";
import { cvList } from "../phone.ts";
import type { Screens } from "../screens.ts";
import { useBeside } from "../theme/look.tsx";
import { SPACE } from "../theme/tokens.ts";
import { type LookNow, useCvs, useLink, useLook } from "../use.ts";
import { makesNew } from "./cvs/makes-new.ts";
import { NewCvButton } from "./cvs/NewCvButton.tsx";
import { recipientWords } from "./finds/job-words.ts";
import { MayBeOld, TicksGone } from "./finds/LookPinned.tsx";
import { StartCvs } from "./finds/StartCvs.tsx";
import { LoadingRows } from "./LoadingRows.tsx";
import { Away, isOutdated, OutdatedNotice } from "./Unreached.tsx";

interface How {
  readonly adjust: boolean;
  readonly goOn: boolean;
}

interface QuestionsProps {
  readonly many: number;
  readonly how: How;
  readonly off: boolean;
  readonly onChange: (how: How) => void;
}

/** Whether the agent adjusts the CV for each job, and goes on by itself after a limit. */
function Questions({ many, how, off, onChange }: QuestionsProps) {
  const { t } = useTranslation();
  const { adjust, goOn } = how;
  return (
    <Card>
      <View style={{ gap: SPACE.m, padding: SPACE.l }}>
        <Words weight="strong" heading>
          {t("findJobs.start.adjustAsk", { count: many })}
        </Words>
        <Option
          label={t("findJobs.start.adjust")}
          chosen={adjust}
          disabled={off}
          onChoose={() => onChange({ ...how, adjust: true })}
        />
        <Option
          label={t("findJobs.start.asIs")}
          chosen={!adjust}
          disabled={off}
          onChoose={() => onChange({ ...how, adjust: false })}
        />
      </View>
      <View style={{ padding: SPACE.l }}>
        <Toggle
          label={t("findJobs.start.goOn")}
          on={goOn}
          disabled={off}
          onTurn={(on) => onChange({ ...how, goOn: on })}
        />
      </View>
    </Card>
  );
}

/** Who gets the profile and the postings. */
function Goes({ agent }: Pick<PhoneLook, "agent">) {
  const { t } = useTranslation();
  if (agent === null) return <Said tone="danger">{t("finds.noAgent")}</Said>;
  return (
    <Words size="small" weight="medium">
      {recipientWords(t, agent)}
    </Words>
  );
}

/** Without a CV nothing starts, and the ticks stay while the person makes one. `made` started before
 * that. */
function NoCvs({ failed, made }: { readonly failed: boolean; readonly made: number }) {
  const { t } = useTranslation();
  const noCvHelp = makesNew() ? t("newCv.forJobs") : t("finds.noCvHelp");
  return (
    <>
      {made === 0 ? null : (
        <Outside>
          <Words>{t("finds.startedNow", { count: made, n: String(made) })}</Words>
        </Outside>
      )}
      <Notice
        icon={failed ? CircleAlert : FileText}
        tone={failed ? "danger" : "link"}
        title={failed ? t("finds.cvsFailed") : t("finds.noCv")}
        help={failed ? t("finds.failedHelp") : noCvHelp}
      >
        {failed ? null : <NewCvButton />}
        <Button label={failed ? t("action.again") : t("cvs.lookAgain")} onPress={cvList.again} />
      </Notice>
    </>
  );
}

/** Why a press started only some of the jobs, or none, with how many it had started. */
function startedWords(
  t: TFunction,
  { kind, count = 0 }: { readonly kind: "agentChanged" | "cvGone"; readonly count?: number },
): string {
  const n = String(count);
  if (kind === "cvGone")
    return count === 0
      ? t("findJobs.start.cvGone")
      : t("findJobs.start.cvGoneMidway", { count, n });
  return count === 0
    ? t("findJobs.start.agentChanged")
    : t("findJobs.start.agentChangedMidway", { count, n });
}

/** Why the last Start did not start all, over the button that tries again. */
function Trouble({ told }: Pick<LookNow, "told">) {
  const { t } = useTranslation();
  if (told === undefined) return null;
  if (told.kind === "lost") return <Said tone="attention">{t("finds.lost")}</Said>;
  if (told.kind === "notArrived") return <Said tone="attention">{t("finds.notArrived")}</Said>;
  if (told.kind === "notTaken") return <Said tone="danger">{t("finds.notTaken")}</Said>;
  if (told.kind !== "agentChanged" && told.kind !== "cvGone") return null;
  return <Said tone="danger">{startedWords(t, told)}</Said>;
}

/** What stays over the yes: that the list may be old, and a tick its job lost meanwhile. */
function Over({ now, connection }: OverProps) {
  return (
    <>
      <MayBeOld {...{ connection }} shown={now} open={now.open} />
      <TicksGone count={now.tickGone} open={now.open} />
    </>
  );
}

interface OverProps {
  readonly now: LookNow;
  readonly connection: Connection;
}

interface FormProps extends OverProps {
  readonly look: PhoneLook;
  readonly jobs: readonly PhoneFound[];
  readonly cvs: readonly ListedCv[];
  readonly off: boolean;
}

/** The whole yes, with Start at the bottom edge. */
function Form({ now, connection, look, jobs, cvs, off }: FormProps) {
  const { t } = useTranslation();
  const [picks, setPicks] = useState<Picks>(new Map());
  const [how, setHow] = useState<How>({ adjust: true, goOn: true });
  const { agent } = look;
  const { open, sending, told } = now;
  const chosen = jobCvs(jobs, cvs, picks);
  const many = jobs.length;
  const starts = () => {
    if (agent === null) return;
    const yes = {
      jobs: chosen.map(({ job, cv }) => ({ job: job.id, cv: cv.id })),
      ...how,
      to: agent,
    };
    void open.press({ kind: "start", yes });
  };
  const isStarting = sending === "start";
  // Huge text leaves no room for it over the button, so it scrolls with the page.
  const roomy = useBeside() === "row";
  const goes = <Goes agent={agent} />;
  return (
    <Page
      pinned={<Over {...{ now, connection }} />}
      footer={
        <View style={{ gap: SPACE.s }}>
          {/* Nobody presses Start without having it in view. */}
          {roomy ? <Outside>{goes}</Outside> : null}
          <Trouble told={told} />
          <Button
            kind="main"
            label={isStarting ? t("findJobs.start.starting") : t("findJobs.start.yes")}
            busy={isStarting}
            disabled={off || agent === null}
            onPress={starts}
          />
        </View>
      }
    >
      <Outside>
        <Words size="title" weight="bold" heading>
          {t("findJobs.start.title", { count: many, n: String(many) })}
        </Words>
        {/* Where it is read before anything else of the yes. */}
        <Words>{t("findJobs.start.submit", { count: many })}</Words>
        {many < 2 ? null : <Words tone="inkMuted">{t("findJobs.start.inTurn")}</Words>}
      </Outside>
      <StartCvs
        {...{ chosen, cvs, off }}
        onPick={(job, cv) => setPicks(new Map([...picks, [job, cv]]))}
      />
      <Questions {...{ many, how, off }} onChange={setHow} />
      <Outside>
        {roomy ? null : goes}
        <Words size="small" tone="inkMuted">
          {t("findJobs.start.each", { count: many })}
        </Words>
      </Outside>
    </Page>
  );
}

/** The person's one yes for the jobs they ticked. It goes back to the list once they started. */
export function PrepareJobs({ route, navigation }: NativeStackScreenProps<Screens, "prepareJobs">) {
  const { t } = useTranslation();
  const now = useLook(route.params.search, false);
  const view = useLink();
  const connection = view.state === "paired" ? view.connection : "away";
  const { rows, trouble } = useCvs();
  const { look, ticks, told } = now;
  const focused = useIsFocused();
  const isOver = told?.kind === "started" || told?.kind === "haveNow" || now.trouble === "gone";
  useEffect(() => {
    if (isOver && focused) navigation.goBack();
  }, [isOver, focused, navigation]);
  // A CV that is gone leaves the choice, and another one takes its place.
  const isCvGone = told?.kind === "cvGone";
  useEffect(() => {
    if (isCvGone) cvList.again();
  }, [isCvGone]);
  const jobs = (look?.jobs ?? []).filter(({ id }) => ticks.some((tick) => tick.id === id));
  if (isOutdated(connection))
    return (
      <Page>
        <OutdatedNotice app={connection} />
      </Page>
    );
  if (look === undefined || isOver) return <Page>{null}</Page>;
  if (jobs.length === 0)
    return (
      <Page>
        <Notice
          icon={SearchCheck}
          tone="inkMuted"
          title={t("finds.noneLeft")}
          help={t("finds.noneLeftHelp")}
        >
          <Button kind="main" label={t("finds.toList")} onPress={() => navigation.goBack()} />
        </Notice>
      </Page>
    );
  if (rows === undefined && connection === "away")
    return (
      <Page>
        <Away />
      </Page>
    );
  if (rows === undefined && trouble === undefined)
    return (
      <Page pinned={<Over {...{ now, connection }} />}>
        <LoadingRows label={t("cvs.loading")} />
      </Page>
    );
  if (rows === undefined || rows.length === 0)
    return (
      <Page>
        <NoCvs failed={rows === undefined} made={(isCvGone && told.count) || 0} />
      </Page>
    );
  return <Form {...{ now, connection, look, jobs }} cvs={rows} off={!canPress(now)} />;
}
