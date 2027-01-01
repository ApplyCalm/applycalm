import Monitor from "lucide-react-native/icons/monitor";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { CvPages } from "@applycalm/core/phone-side/cv-pages";
import { Notice } from "../../parts/Notice.tsx";
import { Page } from "../../parts/Page.tsx";
import { useColours } from "../../theme/look.tsx";
import { HAIRLINE } from "../../theme/tokens.ts";
import { QUIET_MS, useHeld, useLink, usePages } from "../../use.ts";
import { OldBanner } from "../Unreached.tsx";
import { Sheets } from "./Sheets.tsx";

/** For a file the computer draws no pages of. */
function NoPicture() {
  const { t } = useTranslation();
  return (
    <Page>
      <Notice
        icon={Monitor}
        tone="inkMuted"
        title={t("job.pages.none")}
        help={t("job.pages.noneHelp")}
      />
    </Page>
  );
}

interface ReaderProps {
  readonly pages: CvPages;
  /** The lines of the pages begin at the right. */
  readonly fromRight: boolean;
  /** What stands in the pages' place once they are not to be had. */
  readonly over: ReactNode;
}

/** The pages of a file, for as long as the computer gives them. */
export function Reader({ pages, fromRight, over }: ReaderProps) {
  const { t } = useTranslation();
  const colours = useColours();
  const now = usePages(pages);
  const link = useLink();
  const connection = link.state === "paired" ? link.connection : "away";
  const closed = useHeld(connection !== "open", QUIET_MS);
  const { none } = now.shown;
  if (none !== undefined) return none === "noPicture" ? <NoPicture /> : over;
  return (
    <View style={{ flex: 1 }}>
      {closed ? <OldBanner away={connection === "away"} text={t("job.old")} /> : null}
      <View style={{ height: HAIRLINE, backgroundColor: colours.line }} />
      <Sheets {...now} {...{ pages, fromRight }} />
    </View>
  );
}
