import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import Monitor from "lucide-react-native/icons/monitor";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { Screens } from "../screens.ts";
import type { CvPages as Pages } from "../jobs/cv-pages.ts";
import { Notice } from "../parts/Notice.tsx";
import { Page } from "../parts/Page.tsx";
import { useColours } from "../theme/look.tsx";
import { HAIRLINE } from "../theme/tokens.ts";
import { QUIET_MS, useHeld, useLink, usePages, useSentPdf } from "../use.ts";
import { Sheets } from "./pages/Sheets.tsx";
import { OldBanner } from "./Unreached.tsx";

/** Why there are no pages to read, and what to do instead. */
function NoPages({ onComputer = false }: { readonly onComputer?: boolean }) {
  const { t } = useTranslation();
  return (
    <Page>
      {onComputer ? (
        <Notice
          icon={Monitor}
          tone="inkMuted"
          title={t("job.pages.none")}
          help={t("job.pages.noneHelp")}
        />
      ) : (
        <Notice
          icon={CircleAlert}
          tone="attention"
          title={t("job.pages.over")}
          help={t("job.pages.overHelp")}
        />
      )}
    </Page>
  );
}

interface ReaderProps {
  readonly pages: Pages;
  readonly fromRight: boolean;
}

function Reader({ pages, fromRight }: ReaderProps) {
  const { t } = useTranslation();
  const colours = useColours();
  const now = usePages(pages);
  const link = useLink();
  const connection = link.state === "paired" ? link.connection : "away";
  const closed = useHeld(connection !== "open", QUIET_MS);
  const { none } = now.shown;
  if (none !== undefined) return <NoPages onComputer={none === "noPicture"} />;
  return (
    <View style={{ flex: 1 }}>
      {closed ? <OldBanner away={connection === "away"} text={t("job.old")} /> : null}
      <View style={{ height: HAIRLINE, backgroundColor: colours.line }} />
      <Sheets {...now} {...{ pages, fromRight }} />
    </View>
  );
}

/** The PDF that Approve CV would send, page by page, for as long as it is the one that waits. */
export function CvPages({ route, navigation }: NativeStackScreenProps<Screens, "cvPages">) {
  const { t } = useTranslation();
  const pdf = useSentPdf(route.params.application);
  const title = pdf?.own === true ? t("sentFile.own") : t("sentFile.made");
  useEffect(() => navigation.setOptions({ title }), [navigation, title]);
  return pdf === undefined ? <NoPages /> : <Reader {...pdf} />;
}
