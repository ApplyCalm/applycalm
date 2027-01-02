import type { NeedsYou as Needs } from "@applycalm/core/phone-link/messages";
import CircleCheck from "lucide-react-native/icons/circle-check";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { LinkView } from "@applycalm/core/phone-side/phone-link";
import { Banner } from "../parts/Banner.tsx";
import { Card } from "../parts/Card.tsx";
import { Notice } from "../parts/Notice.tsx";
import { Page } from "../parts/Page.tsx";
import { SectionTitle } from "../parts/SectionTitle.tsx";
import { linePresses } from "../phone.ts";
import { useLanguage } from "../theme/look.tsx";
import { SPACE } from "../theme/tokens.ts";
import { QUIET_MS, useComputerNow, useHeld, useLinePresses, useLink } from "../use.ts";
import { ToldBanner } from "./application/Told.tsx";
import { useAfterInitial } from "./ApplicationRow.tsx";
import { waitsForPerson } from "./cvs/import-row.ts";
import { NewCvRow } from "./cvs/NewCvRow.tsx";
import { NewJobs } from "./finds/NewJobs.tsx";
import { atWorkBeside } from "@applycalm/core/phone-side/line-rows";
import { LineCard } from "./LineCard.tsx";
import { LoadingRows } from "./LoadingRows.tsx";
import type { Need } from "@applycalm/core/phone-side/needs";
import { needGroups } from "@applycalm/core/phone-side/need-groups";
import { NeedRow } from "./NeedRow.tsx";
import { overLists } from "./pinned.ts";
import { ReadyCard } from "./ReadyCard.tsx";
import { waitingTime } from "./row-time.ts";
import { AddLink } from "./start/AddLink.tsx";
import { Away, isOutdated, OldBanner, OldList, OutdatedNotice } from "./Unreached.tsx";
import { WorkingRow } from "./WorkingRow.tsx";

type PairedView = Extract<LinkView, { readonly state: "paired" }>;

interface ListProps {
  readonly waiting: Needs["waiting"];
  readonly now: number | undefined;
}

function List({ waiting, now }: ListProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const inset = useAfterInitial();
  const timeOf = ({ since: at }: Need) => waitingTime(t, { at, now, language });
  if (waiting.length === 0)
    return (
      <Notice
        icon={CircleCheck}
        tone="success"
        title={t("needs.none")}
        help={t("needs.noneHelp")}
      />
    );
  const { ready, answer } = needGroups(waiting);
  return (
    <>
      {ready.length === 0 ? null : (
        <View style={{ gap: SPACE.s }}>
          <SectionTitle>{t("needs.readyGroup")}</SectionTitle>
          <View style={{ gap: SPACE.m }}>
            {ready.map((need) => (
              <ReadyCard key={`${need.application} ${need.key}`} need={need} time={timeOf(need)} />
            ))}
          </View>
        </View>
      )}
      {answer.length === 0 ? null : (
        <Card title={t("needs.answerGroup")} inset={inset}>
          {answer.map((need) => (
            <NeedRow key={`${need.application} ${need.key}`} need={need} time={timeOf(need)} />
          ))}
        </Card>
      )}
    </>
  );
}

interface ListsProps {
  readonly view: PairedView & Pick<Needs, "waiting">;
  /** The computer's time, while the phone can be sure of it. */
  readonly now: number | undefined;
}

/** Every application at work: those that wait for the person, for the agent and for nothing. */
function Lists({ view, now }: ListsProps) {
  const { t } = useTranslation();
  const inset = useAfterInitial();
  const { connection, waiting, line, old } = view;
  const { sending } = useLinePresses();
  const atWork = atWorkBeside(view.atWork, line);
  const fresh = view.newJobs?.fresh ?? [];
  const isCvWaiting = waitsForPerson(view.cvImport);
  return (
    <>
      {isCvWaiting ? <NewCvRow /> : null}
      {isCvWaiting && waiting.length === 0 ? null : <List waiting={waiting} now={now} />}
      {fresh.length === 0 ? null : <NewJobs fresh={fresh} />}
      {line === undefined ? null : (
        <LineCard
          line={line}
          off={connection !== "open" || old || sending}
          onPress={(press) => void linePresses.press(press)}
        />
      )}
      {atWork.length === 0 ? null : (
        <Card title={t("needs.workingOn")} inset={inset}>
          {atWork.map(({ working, ...of }) => (
            <WorkingRow key={of.application} of={of} working={working === true} />
          ))}
        </Card>
      )}
      {fresh.length === 0 ? <NewJobs fresh={fresh} /> : null}
    </>
  );
}

/** What stays over the lists: that they are old, or what became of a press on the line. */
function Pinned({ closed, away }: { readonly closed: boolean; readonly away: boolean }) {
  const { t } = useTranslation();
  const { sending, told } = useLinePresses();
  const slow = useHeld(sending, QUIET_MS);
  const over = overLists({ closed, slow, told });
  return (
    <>
      {over.includes("lost") ? <OldBanner away={away} text={t("job.told.lost")} /> : null}
      {over.includes("old") ? <OldList away={away} /> : null}
      {over.includes("slow") ? <Banner text={t("job.sending")} /> : null}
      {told !== undefined && over.includes("told") ? (
        <ToldBanner told={told} onClose={told === "lost" ? undefined : linePresses.heard} />
      ) : null}
    </>
  );
}

/** Every application at work and what it waits for, or why the phone cannot say. */
export function NeedsYou() {
  const { t } = useTranslation();
  const title = t("needs.title");
  const view = useLink();
  const paired = view.state === "paired" ? view : undefined;
  const closed = useHeld(
    paired !== undefined && (paired.connection !== "open" || paired.old),
    QUIET_MS,
  );
  const now = useComputerNow(closed);
  if (paired === undefined) return <Page large={title}>{null}</Page>;
  const { connection, waiting } = paired;
  if (isOutdated(connection))
    return (
      <Page large={title}>
        <OutdatedNotice app={connection} />
      </Page>
    );
  if (waiting === undefined)
    return (
      <Page large={title}>
        {connection === "away" ? <Away /> : <LoadingRows label={t("needs.loading")} />}
      </Page>
    );
  return (
    <Page
      large={title}
      action={<AddLink />}
      pinned={<Pinned closed={closed} away={connection === "away"} />}
    >
      <Lists view={{ ...paired, waiting }} now={now} />
    </Page>
  );
}
