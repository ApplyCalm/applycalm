import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import type { Screens } from "../screens.ts";
import { Notice } from "../parts/Notice.tsx";
import { Page } from "../parts/Page.tsx";
import { useSentPdf } from "../use.ts";
import { Reader } from "./pages/Reader.tsx";

/** The CV changed or waits no more, so its pages are not to be had. */
function NoPages() {
  const { t } = useTranslation();
  return (
    <Page>
      <Notice
        icon={CircleAlert}
        tone="attention"
        title={t("job.pages.over")}
        help={t("job.pages.overHelp")}
      />
    </Page>
  );
}

/** The PDF that Approve CV would send, page by page, for as long as it is the one that waits. */
export function CvPages({ route, navigation }: NativeStackScreenProps<Screens, "cvPages">) {
  const { t } = useTranslation();
  const pdf = useSentPdf(route.params.application);
  const title = pdf?.own === true ? t("sentFile.own") : t("sentFile.made");
  useEffect(() => navigation.setOptions({ title }), [navigation, title]);
  return pdf === undefined ? <NoPages /> : <Reader {...pdf} over={<NoPages />} />;
}
