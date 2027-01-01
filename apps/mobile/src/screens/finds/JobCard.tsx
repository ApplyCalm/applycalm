import BriefcaseBusiness from "lucide-react-native/icons/briefcase-business";
import Check from "lucide-react-native/icons/check";
import CircleHelp from "lucide-react-native/icons/circle-help";
import CircleSlash from "lucide-react-native/icons/circle-slash";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import Minus from "lucide-react-native/icons/minus";
import type { LucideIcon } from "lucide-react-native";
import type { PhoneFound } from "@applycalm/core/phone-link/find-jobs";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";
import { isFree } from "../../finds/ticks.ts";
import { isolated } from "../../isolated.ts";
import { directionOf } from "../../languages.ts";
import { Icon } from "../../parts/Icon.tsx";
import { IconButton } from "../../parts/IconButton.tsx";
import { Marked } from "../../parts/Marked.tsx";
import { Tick } from "../../parts/Tick.tsx";
import { Words } from "../../parts/Words.tsx";
import { useBeside, useColours, useDirection, useLanguage } from "../../theme/look.tsx";
import { type Colours, CORNER, EDGE, OFF, SPACE, SWITCH, TOUCH } from "../../theme/tokens.ts";
import { STATUS_MARKS } from "../applications/status-marks.ts";
import { statusWords } from "../applications/status-words.ts";
import { aboutWords, reasonWords } from "./job-words.ts";

interface FactProps {
  readonly icon: LucideIcon;
  readonly tone: keyof Colours;
  /** What the icon means, in a word before the line. */
  readonly means?: string;
  readonly text: string;
}

/** One line on a job behind its mark, which starts at the side the app is read from. */
function FactLine({ icon, tone, means, text }: FactProps) {
  const beside = useBeside();
  const lead = `${means ?? ""} `;
  return (
    <View style={{ flexDirection: beside, alignItems: "flex-start", gap: SPACE.s }}>
      <Icon {...{ icon, tone }} before={beside === "row" ? "small" : undefined} />
      <Words size="small" fills={beside === "row"}>
        {means === undefined ? null : (
          <Words size="small" tone="inkMuted">
            {lead}
          </Words>
        )}
        {isolated(text)}
      </Words>
    </View>
  );
}

/** Why it is left out, what fits, what is missing and what the posting says nothing about. */
function Facts({ job }: { readonly job: PhoneFound }) {
  const { t } = useTranslation();
  const { fits, gap, missing } = job;
  const reason = reasonWords(t, job.why);
  return (
    <>
      {reason === undefined ? null : <FactLine icon={Minus} tone="attention" text={reason} />}
      {fits === null ? null : (
        <FactLine icon={Check} tone="success" means={t("findJobs.look.fits")} text={fits} />
      )}
      {gap === null ? null : (
        <FactLine icon={Minus} tone="attention" means={t("findJobs.look.gap")} text={gap} />
      )}
      {missing.length === 0 ? null : (
        <FactLine
          icon={CircleHelp}
          tone="inkMuted"
          text={t("findJobs.look.silent", { what: missing.map(isolated).join(" · ") })}
        />
      )}
    </>
  );
}

/** How far its application is, or that the person said no. */
function Came({ job }: { readonly job: PhoneFound }) {
  const { t } = useTranslation();
  if (job.application === null)
    return job.no ? (
      <Marked icon={CircleSlash} tone="inkMuted" text={t("findAgain.saidNo")} state />
    ) : null;
  return (
    <>
      {job.came === null ? null : (
        <Marked {...STATUS_MARKS[job.came]} text={statusWords(t)[job.came]} state />
      )}
      <Words size="small" weight="strong" tone="link">
        {t("findJobs.look.started")}
      </Words>
    </>
  );
}

interface JobCardProps {
  readonly job: PhoneFound;
  readonly ticked: boolean;
  /** Whether a new job is marked, as others stand beside it. */
  readonly marked: boolean;
  /** Nothing can be ticked now, or no more. */
  readonly off: boolean;
  readonly onTick: () => void;
  readonly onOpen: (application: string) => void;
  readonly onMore: () => void;
}

/** The title in its own direction, with what the list says of the job under it. */
function About({ job, marked }: Pick<JobCardProps, "job" | "marked">) {
  const { t } = useTranslation();
  const language = useLanguage();
  const direction = directionOf(job.title, useDirection());
  const lead = `${t("findPages.isNew")}  `;
  return (
    <View style={{ gap: SPACE.xs }}>
      <View style={{ direction }}>
        <Words weight="strong">{job.title}</Words>
      </View>
      <Words size="small" tone="inkMuted">
        {job.fresh && marked ? (
          <Words size="small" weight="strong" tone="link">
            {lead}
          </Words>
        ) : null}
        {aboutWords(t, job, language)}
      </Words>
    </View>
  );
}

const markOf = (job: PhoneFound): LucideIcon =>
  job.application === null ? CircleSlash : BriefcaseBusiness;

/** The box to tick, or why there is none. All are as wide, so the words of every card start at one
 * edge. */
function Mark({ job, ticked, off }: Pick<JobCardProps, "job" | "ticked" | "off">) {
  const free = isFree(job);
  const beside = useBeside() === "row";
  return (
    <View
      style={{
        minWidth: SWITCH.circle,
        alignItems: beside ? "center" : "flex-start",
        paddingTop: SPACE.xs / 2,
        opacity: free && off && !ticked ? OFF : 1,
      }}
    >
      {free ? <Tick on={ticked} /> : <Icon icon={markOf(job)} />}
    </View>
  );
}

/** The way to what else can be done with the job. Under huge text it lies over the title. */
function More({ title, onMore }: Pick<JobCardProps, "onMore"> & { readonly title: string }) {
  const { t } = useTranslation();
  const over = useBeside() === "column";
  return (
    <View
      style={{
        paddingTop: SPACE.xs,
        paddingEnd: SPACE.xs,
        ...(over ? { position: "absolute", top: 0, end: 0 } : {}),
      }}
    >
      <IconButton icon={Ellipsis} label={t("finds.options", { title })} onPress={onMore} />
    </View>
  );
}

const FILLS = { flexGrow: 1, flexShrink: 1 } as const;

/** One found job. A press ticks it, or opens the application it has. */
export function JobCard(props: JobCardProps) {
  const { job, ticked, marked, off, onTick, onOpen, onMore } = props;
  const { t } = useTranslation();
  const colours = useColours();
  // Huge text takes the whole width, under the box and the button.
  const beside = useBeside();
  const free = isFree(job);
  const { application } = job;
  const title = isolated(job.title);
  const still = !free && application === null;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        overflow: "hidden",
        borderRadius: CORNER.card,
        borderWidth: EDGE,
        borderColor: ticked ? colours.action : colours.raised,
        backgroundColor: colours.raised,
      }}
    >
      <Pressable
        accessibilityRole={free ? "checkbox" : still ? "text" : "button"}
        accessibilityState={free ? { checked: ticked, disabled: off } : {}}
        accessibilityHint={
          free
            ? t("finds.tick", { title })
            : still
              ? undefined
              : t("findJobs.look.startedNamed", { title })
        }
        disabled={free ? off : still}
        onPress={() => (application === null ? onTick() : onOpen(application))}
        style={({ pressed }) => ({
          flexDirection: beside,
          flexGrow: 1,
          flexShrink: 1,
          gap: SPACE.m,
          minHeight: TOUCH,
          padding: SPACE.l,
          ...(beside === "row" ? { paddingEnd: 0 } : {}),
          backgroundColor: pressed ? colours.lit : undefined,
        })}
      >
        <Mark {...{ job, ticked, off }} />
        <View style={{ ...(beside === "row" ? FILLS : {}), gap: SPACE.s }}>
          <About {...{ job, marked }} />
          <Came job={job} />
          <Facts job={job} />
        </View>
      </Pressable>
      <More {...{ title, onMore }} />
    </View>
  );
}
