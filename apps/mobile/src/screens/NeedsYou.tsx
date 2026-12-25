import type { NeedsYou as Needs } from "@applycalm/core/phone-link/messages";
import CircleCheck from "lucide-react-native/icons/circle-check";
import { useTranslation } from "react-i18next";
import { useWindowDimensions, View } from "react-native";
import type { LinkView } from "../link/phone-link.ts";
import { Banner } from "../parts/Banner.tsx";
import { Card } from "../parts/Card.tsx";
import { Notice } from "../parts/Notice.tsx";
import { Page } from "../parts/Page.tsx";
import { SectionTitle } from "../parts/SectionTitle.tsx";
import { useTileSide } from "../parts/Tile.tsx";
import { linePresses } from "../phone.ts";
import { useBeside, useColours } from "../theme/look.tsx";
import { CORNER, LINE_HEIGHT, SIDE, SIZE, SPACE } from "../theme/tokens.ts";
import { QUIET_MS, useHeld, useLinePresses, useLink } from "../use.ts";
import { ToldBanner } from "./application/Told.tsx";
import { AFTER_INITIAL } from "./ApplicationRow.tsx";
import { atWorkBeside } from "./line-rows.ts";
import { LineCard } from "./LineCard.tsx";
import { needGroups } from "./need-groups.ts";
import { NeedRow } from "./NeedRow.tsx";
import { overLists } from "./pinned.ts";
import { ReadyCard } from "./ReadyCard.tsx";
import { Away, isOutdated, OldBanner, OutdatedNotice } from "./Unreached.tsx";
import { WorkingRow } from "./WorkingRow.tsx";

type PairedView = Extract<LinkView, { readonly state: "paired" }>;

const WAITING_ROWS = ["first", "second", "third"] as const;
/** The company, the role and what waits: how wide each bar is, and the text it stands for. */
const BARS = [
  ["45%", "body"],
  ["70%", "small"],
  ["60%", "small"],
] as const;

/** The shape of the list, until the computer has said what waits. */
function Loading() {
  const { t } = useTranslation();
  const colours = useColours();
  const beside = useBeside();
  const { fontScale } = useWindowDimensions();
  const bar = { borderRadius: CORNER.chip, backgroundColor: colours.lit };
  const side = useTileSide(SIDE.tile);
  // A bar is as tall as the letters and stands in a line of the text's own height.
  const line = (size: "body" | "small") => ({
    height: SIZE[size] * fontScale,
    marginVertical: (SIZE[size] * (LINE_HEIGHT.en - 1) * fontScale) / 2,
  });
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={t("needs.loading")}>
      <Card inset={AFTER_INITIAL}>
        {WAITING_ROWS.map((row) => (
          <View key={row} style={{ flexDirection: beside, gap: SPACE.m, padding: SPACE.l }}>
            <View style={{ ...bar, borderRadius: CORNER.tile, width: side, height: side }} />
            <View style={{ flexGrow: 1 }}>
              {BARS.map(([width, size]) => (
                <View key={width} style={{ ...bar, ...line(size), width }} />
              ))}
            </View>
          </View>
        ))}
      </Card>
    </View>
  );
}

function List({ waiting }: { readonly waiting: Needs["waiting"] }) {
  const { t } = useTranslation();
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
              <ReadyCard key={`${need.application} ${need.key}`} need={need} />
            ))}
          </View>
        </View>
      )}
      {answer.length === 0 ? null : (
        <Card title={t("needs.answerGroup")} inset={AFTER_INITIAL}>
          {answer.map((need) => (
            <NeedRow key={`${need.application} ${need.key}`} need={need} />
          ))}
        </Card>
      )}
    </>
  );
}

interface ListsProps {
  readonly view: PairedView & Pick<Needs, "waiting">;
}

/** Every application at work: those that wait for the person, for the agent and for nothing. */
function Lists({ view }: ListsProps) {
  const { t } = useTranslation();
  const { connection, waiting, line, old } = view;
  const { sending } = useLinePresses();
  const atWork = atWorkBeside(view.atWork, line);
  return (
    <>
      <List waiting={waiting} />
      {line === undefined ? null : (
        <LineCard
          line={line}
          off={connection !== "open" || old || sending}
          onPress={(press) => void linePresses.press(press)}
        />
      )}
      {atWork.length === 0 ? null : (
        <Card title={t("needs.workingOn")} inset={AFTER_INITIAL}>
          {atWork.map(({ working, ...of }) => (
            <WorkingRow key={of.application} of={of} working={working === true} />
          ))}
        </Card>
      )}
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
      {over.includes("old") ? <OldBanner away={away} text={t("needs.awayShort")} /> : null}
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
  if (paired === undefined) return <Page large={title}>{null}</Page>;
  const { connection, waiting } = paired;
  if (isOutdated(connection))
    return (
      <Page large={title}>
        <OutdatedNotice app={connection} />
      </Page>
    );
  if (waiting === undefined)
    return <Page large={title}>{connection === "away" ? <Away /> : <Loading />}</Page>;
  return (
    <Page large={title} pinned={<Pinned closed={closed} away={connection === "away"} />}>
      <Lists view={{ ...paired, waiting }} />
    </Page>
  );
}
