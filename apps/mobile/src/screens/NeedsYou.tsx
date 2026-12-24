import type { NeedsYou as Needs } from "@applycalm/core/phone-link/messages";
import CircleCheck from "lucide-react-native/icons/circle-check";
import { useTranslation } from "react-i18next";
import { useWindowDimensions, View } from "react-native";
import { Card } from "../parts/Card.tsx";
import { Notice } from "../parts/Notice.tsx";
import { Page } from "../parts/Page.tsx";
import { useBeside, useColours } from "../theme/look.tsx";
import { CORNER, LINE_HEIGHT, MOST, SIZE, SPACE } from "../theme/tokens.ts";
import { QUIET_MS, useHeld, useLink } from "../use.ts";
import { NeedRow } from "./NeedRow.tsx";
import { Away, isOutdated, OldBanner, OutdatedNotice } from "./Unreached.tsx";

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
    <Card>
      {waiting.map((need) => (
        <NeedRow key={`${need.application} ${need.key}`} need={need} />
      ))}
    </Card>
  );
}

/** Every application that waits for the person, or why the phone cannot say. */
export function NeedsYou() {
  const { t } = useTranslation();
  const view = useLink();
  const paired = view.state === "paired" ? view : undefined;
  const closed = useHeld(
    paired !== undefined && (paired.connection !== "open" || paired.old),
    QUIET_MS,
  );
  if (paired === undefined) return <Page>{null}</Page>;
  const { connection, waiting } = paired;
  if (isOutdated(connection))
    return (
      <Page>
        <OutdatedNotice app={connection} />
      </Page>
    );
  if (waiting === undefined) return <Page>{connection === "away" ? <Away /> : <Loading />}</Page>;
  const old = <OldBanner away={connection === "away"} text={t("needs.awayShort")} />;
  return (
    <Page pinned={closed ? old : null}>
      <List waiting={waiting} />
    </Page>
  );
}
