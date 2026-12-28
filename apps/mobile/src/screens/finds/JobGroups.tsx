import { CHOSEN_MAX, type PhoneFound, type PhoneLook } from "@applycalm/core/phone-link/find-jobs";
import Monitor from "lucide-react-native/icons/monitor";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { LookShown, OpenLook } from "../../finds/open-look.ts";
import { isFree } from "../../finds/ticks.ts";
import { joined } from "../../isolated.ts";
import { Button } from "../../parts/Button.tsx";
import { Marked } from "../../parts/Marked.tsx";
import { Outside } from "../../parts/Outside.tsx";
import { SectionTitle } from "../../parts/SectionTitle.tsx";
import { Words } from "../../parts/Words.tsx";
import { useLanguage } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { leftOutWords } from "./job-words.ts";
import { endWords } from "./look-words.ts";
import { JobCard } from "./JobCard.tsx";
import { JobSheet } from "./JobSheet.tsx";

/** How many rows of a group show at first, and how many a press on Show more brings. */
const PART = 20;

type Group = PhoneFound["group"];

interface GroupsProps {
  readonly look: PhoneLook;
  readonly ticks: LookShown["ticks"];
  readonly open: OpenLook;
  readonly off: boolean;
  readonly onOpen: (application: string) => void;
}

interface GroupProps extends GroupsProps {
  readonly group: Group;
  readonly onMore: (job: string) => void;
}

/** The rows of one group, some at a time. */
function Rows({ look, ticks, open, off, group, onOpen, onMore }: GroupProps) {
  const { t } = useTranslation();
  const [most, setMost] = useState(PART);
  const rows = look.jobs.filter((job) => job.group === group);
  const marked = look.jobs.some(({ fresh }) => !fresh);
  return (
    <>
      {rows.slice(0, most).map((job) => {
        const ticked = ticks.some(({ id }) => id === job.id);
        return (
          <JobCard
            key={job.id}
            {...{ job, ticked, marked, onOpen }}
            off={off || (!ticked && ticks.length >= CHOSEN_MAX)}
            onTick={() => open.tick(job.id)}
            onMore={() => onMore(job.id)}
          />
        );
      })}
      {rows.length <= most ? null : (
        <Button label={t("finds.showMore")} onPress={() => setMost(most + PART)} />
      )}
    </>
  );
}

function Group({ name, ...props }: GroupProps & { readonly name: string }) {
  const count = props.look.counts[props.group];
  // The new jobs of a long list can leave a group with none to show.
  if (!props.look.jobs.some(({ group }) => group === props.group)) return null;
  const title = `${name}  ${count}`;
  return (
    <View style={{ gap: SPACE.s }}>
      <SectionTitle>{title}</SectionTitle>
      <Rows {...props} />
    </View>
  );
}

/** The jobs left out, folded under why, unless there is no other job. */
function LeftOut(props: GroupProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { good, look: worth, open, out } = props.look.counts;
  const [unfolds, setUnfolds] = useState<boolean>();
  if (!props.look.jobs.some(({ group }) => group === "out")) return null;
  const isAlone = good + worth + open === 0;
  const shows = unfolds ?? isAlone;
  const whys = leftOutWords(
    t,
    props.look.jobs.filter(({ group }) => group === "out"),
  );
  const title = `${t("findJobs.look.leftOut")}  ${out}`;
  return (
    <View style={{ gap: SPACE.s }}>
      <SectionTitle>{title}</SectionTitle>
      <Outside>
        <Words size="small" tone="inkMuted">
          {joined(whys, language)}
        </Words>
      </Outside>
      {shows ? <Rows {...props} /> : null}
      <Button
        label={shows ? t("finds.hideOut") : t("finds.showOut")}
        onPress={() => setUnfolds(!shows)}
      />
    </View>
  );
}

/** The jobs in their groups, and the sheet with what the person can do with one of them. */
export function JobGroups(props: GroupsProps) {
  const { t } = useTranslation();
  const { look, open, off } = props;
  const [about, setAbout] = useState<string>();
  const { good, look: worth, open: unjudged, out } = look.counts;
  const total = good + worth + unjudged + out;
  const job = look.jobs.find(({ id }) => id === about);
  const each = { ...props, onMore: setAbout };
  const end = endWords(t, look);
  return (
    <>
      {look.jobs.some(isFree) ? (
        <Outside>
          <Words size="small" tone="inkMuted">
            {t("finds.how")}
          </Words>
        </Outside>
      ) : null}
      <Group {...each} group="good" name={t("findJobs.look.good")} />
      <Group {...each} group="look" name={t("findJobs.look.worth")} />
      <Group {...each} group="open" name={t("findJobs.look.open")} />
      <LeftOut {...each} group="out" />
      {look.jobs.length === total ? null : (
        <Outside>
          <Words size="small" tone="inkMuted">
            {t("finds.first", { shown: String(look.jobs.length), total: String(total) })}
          </Words>
        </Outside>
      )}
      {end === undefined || look.jobs.length === 0 ? null : (
        <Outside>
          <Marked icon={Monitor} tone="inkMuted" text={end} />
        </Outside>
      )}
      {job === undefined ? null : (
        <JobSheet {...{ job, open, off }} onClose={() => setAbout(undefined)} />
      )}
    </>
  );
}
