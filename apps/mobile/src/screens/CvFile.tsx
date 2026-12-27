import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { CvPages } from "../jobs/cv-pages.ts";
import { writtenFromRight } from "../languages.ts";
import { Page } from "../parts/Page.tsx";
import { link } from "../phone.ts";
import type { Screens } from "../screens.ts";
import { useCv } from "../use.ts";
import { GoneCv } from "./cv/NoCv.tsx";
import { Reader } from "./pages/Reader.tsx";

/** Every page of a CV's file: the person's own, or the PDF ApplyCalm makes of the CV. */
export function CvFile({ route, navigation }: NativeStackScreenProps<Screens, "cvFile">) {
  const { t } = useTranslation();
  const { id, own } = route.params;
  const { cv } = useCv(id);
  const [pages] = useState(() => new CvPages(link.ask, { id, own }));
  const title = own ? t("sentFile.own") : t("sentFile.made");
  useEffect(() => navigation.setOptions({ title }), [navigation, title]);
  const gone = (
    <Page>
      <GoneCv onBack={() => navigation.popToTop()} />
    </Page>
  );
  return <Reader {...{ pages }} fromRight={writtenFromRight(cv?.language ?? "")} over={gone} />;
}
