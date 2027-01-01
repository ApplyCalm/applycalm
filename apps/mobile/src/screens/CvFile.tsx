import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { CvPages } from "@applycalm/core/phone-side/cv-pages";
import { writtenFromRight } from "../languages.ts";
import { Page } from "../parts/Page.tsx";
import { link } from "../phone.ts";
import type { Screens } from "../screens.ts";
import { useCv } from "../use.ts";
import { GoneCv } from "./cv/NoCv.tsx";
import { Reader } from "./pages/Reader.tsx";

interface GoneProps {
  readonly here: boolean;
  /** Reads the CV again. */
  readonly look: () => void;
  readonly onBack: () => void;
}

/** The CV is gone. The phone reads that too, or a form under this screen would hold the way back. */
function Gone({ look, ...props }: GoneProps) {
  useEffect(look, [look]);
  return (
    <Page>
      <GoneCv {...props} />
    </Page>
  );
}

/** Every page of a CV's file: the person's own, or the PDF ApplyCalm makes of the CV. */
export function CvFile({ route, navigation }: NativeStackScreenProps<Screens, "cvFile">) {
  const { t } = useTranslation();
  const { id, own } = route.params;
  const { cv, end, open } = useCv(id);
  const [pages] = useState(() => new CvPages(link.ask, { id, own }));
  const title = own ? t("sentFile.own") : t("sentFile.made");
  useEffect(() => navigation.setOptions({ title }), [navigation, title]);
  const gone = (
    <Gone here={end === "removed"} look={open.look} onBack={() => navigation.popToTop()} />
  );
  return <Reader {...{ pages }} fromRight={writtenFromRight(cv?.language ?? "")} over={gone} />;
}
