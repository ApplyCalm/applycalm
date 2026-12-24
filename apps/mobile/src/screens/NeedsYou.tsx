import type { NeedsYou as Needs } from "@applycalm/core/phone-link/messages";
import CircleCheck from "lucide-react-native/icons/circle-check";
import Download from "lucide-react-native/icons/download";
import RotateCw from "lucide-react-native/icons/rotate-cw";
import Unplug from "lucide-react-native/icons/unplug";
import { useTranslation } from "react-i18next";
import { Linking, useWindowDimensions, View } from "react-native";
import type { Connection } from "../link/phone-link.ts";
import { Button } from "../parts/Button.tsx";
import { Card } from "../parts/Card.tsx";
import { Icon } from "../parts/Icon.tsx";
import { Notice } from "../parts/Notice.tsx";
import { Page } from "../parts/Page.tsx";
import { Said } from "../parts/Said.tsx";
import { Spinner } from "../parts/Spinner.tsx";
import { Words } from "../parts/Words.tsx";
import { link } from "../phone.ts";
import { useBeside, useColours } from "../theme/look.tsx";
import { CORNER, HAIRLINE, LINE_HEIGHT, MOST, SIZE, SPACE } from "../theme/tokens.ts";
import { useHeld, useLink } from "../use.ts";
import { NeedRow } from "./NeedRow.tsx";

/** A connection that is back sooner than this is never said to be lost, as in T3 Code. */
const QUIET_MS = 800;
const WAITING_ROWS = ["first", "second", "third"] as const;
/** The company, the role and what waits: how wide each bar is, and the text it stands for. */
const BARS = [
  ["45%", "body"],
  ["70%", "body"],
  ["60%", "small"],
] as const;

/** The shape of the list, until the computer has said what waits. */
function Loading() {
  const { t } = useTranslation();
  const colours = useColours();
  const beside = useBeside();
  const { fontScale } = useWindowDimensions();
  const bar = { borderRadius: CORNER.chip, backgroundColor: colours.lit };
  const side = SPACE.xxl * Math.max(1, Math.min(fontScale, MOST.mark));
  // A bar is as tall as the letters and stands in a line of the text's own height.
  const line = (size: "body" | "small") => ({
    height: SIZE[size] * fontScale,
    marginVertical: (SIZE[size] * (LINE_HEIGHT.en - 1) * fontScale) / 2,
  });
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={t("needs.loading")}>
      <Card>
        {WAITING_ROWS.map((row) => (
          <View key={row} style={{ flexDirection: beside, gap: SPACE.m, padding: SPACE.l }}>
            <View style={{ ...bar, width: side, height: side }} />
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

/** Over a list from before the connection was lost: that it may be old, and what the phone does. */
function OldList({ connection }: { readonly connection: Connection }) {
  const { t } = useTranslation();
  const colours = useColours();
  const beside = useBeside();
  const away = connection === "away";
  return (
    <View
      style={{
        gap: SPACE.m,
        padding: SPACE.l,
        borderRadius: CORNER.card,
        borderWidth: HAIRLINE,
        borderColor: colours.line,
        backgroundColor: colours.sunken,
      }}
    >
      <View style={{ flexDirection: beside, alignItems: "flex-start", gap: SPACE.m }}>
        {away ? <Icon icon={Unplug} tone="attention" before="body" /> : <Spinner />}
        <Said fills={beside === "row"}>{away ? t("needs.awayShort") : t("needs.calling")}</Said>
      </View>
      {away ? <Button label={t("action.again")} onPress={() => link.front()} /> : null}
    </View>
  );
}

function Away() {
  const { t } = useTranslation();
  return (
    <Notice icon={Unplug} tone="attention" title={t("needs.away")} help={t("needs.awayHelp")}>
      <Button kind="main" icon={RotateCw} label={t("action.again")} onPress={() => link.front()} />
      <Button label={t("action.phoneSettings")} onPress={() => void Linking.openSettings()} />
    </Notice>
  );
}

function Outdated({ app }: { readonly app: "updatePhone" | "updateComputer" }) {
  const { t } = useTranslation();
  const [title, help] =
    app === "updatePhone"
      ? [t("failed.updatePhone"), t("failed.updatePhoneHelp")]
      : [t("failed.updateComputer"), t("failed.updateComputerHelp")];
  return (
    <Notice icon={Download} tone="attention" title={title} help={help}>
      <Button label={t("action.again")} onPress={() => link.front()} />
    </Notice>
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
  return (
    <View style={{ gap: SPACE.m }}>
      <Card>
        {waiting.map((need) => (
          <NeedRow key={`${need.application} ${need.key}`} need={need} />
        ))}
      </Card>
      <Words size="small" tone="inkMuted">
        {t("needs.answerThere")}
      </Words>
    </View>
  );
}

/** Every application that waits for the person, or why the phone cannot say. */
export function NeedsYou() {
  const view = useLink();
  const paired = view.state === "paired" ? view : undefined;
  const closed = useHeld(
    paired !== undefined && (paired.connection !== "open" || paired.old),
    QUIET_MS,
  );
  if (paired === undefined) return <Page>{null}</Page>;
  const { connection, waiting } = paired;
  if (connection === "updatePhone" || connection === "updateComputer")
    return (
      <Page>
        <Outdated app={connection} />
      </Page>
    );
  if (waiting === undefined) return <Page>{connection === "away" ? <Away /> : <Loading />}</Page>;
  return (
    <Page>
      {closed ? <OldList connection={connection} /> : null}
      <List waiting={waiting} />
    </Page>
  );
}
