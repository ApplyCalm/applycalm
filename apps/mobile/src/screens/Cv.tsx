import type { PhoneCv } from "@applycalm/core/phone-link/cvs";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useTranslation } from "react-i18next";
import { joined } from "../isolated.ts";
import { nameOfLanguage } from "../language-names.ts";
import { Button } from "../parts/Button.tsx";
import { Outside } from "../parts/Outside.tsx";
import { Page } from "../parts/Page.tsx";
import { Words } from "../parts/Words.tsx";
import type { Screens } from "../screens.ts";
import { useLanguage } from "../theme/look.tsx";
import { useCv, useLink } from "../use.ts";
import { CvPinned } from "./cv/CvPinned.tsx";
import { FirstPage } from "./cv/FirstPage.tsx";
import { NoCv } from "./cv/NoCv.tsx";
import { SentFile } from "./cv/SentFile.tsx";
import { UsedBy } from "./cv/UsedBy.tsx";
import { isOutdated, OutdatedNotice } from "./Unreached.tsx";

/** The CV's own name, its language and its title. */
function Head({ cv }: { readonly cv: PhoneCv }) {
  const language = useLanguage();
  const { name, title, language: code } = cv;
  const about = [nameOfLanguage(code, language) ?? code, ...(title === "" ? [] : [title])];
  return (
    <Outside>
      <Words size="title" weight="bold" heading>
        {name}
      </Words>
      <Words tone="inkMuted">{joined(about, language)}</Words>
    </Outside>
  );
}

/** One of the person's CVs: its pages, the file employers get, what used it, and the way to its
 * form. */
export function Cv({ route, navigation }: NativeStackScreenProps<Screens, "cv">) {
  const { t } = useTranslation();
  const now = useCv(route.params.id);
  const view = useLink();
  const { cv, open, old, sending } = now;
  if (view.state === "paired" && isOutdated(view.connection))
    return (
      <Page>
        <OutdatedNotice app={view.connection} />
      </Page>
    );
  if (cv === undefined)
    return (
      <Page>
        <NoCv now={now} onBack={() => navigation.popToTop()} />
      </Page>
    );
  const off = old || sending !== undefined;
  const edit = () => {
    open.edit();
    navigation.navigate("cvEdit", route.params);
  };
  return (
    <Page
      pinned={<CvPinned now={now} />}
      footer={<Button kind="main" label={t("cvs.edit")} disabled={off} onPress={edit} />}
    >
      <Head cv={cv} />
      {/* A changed CV prints other pages, and another file has its own. */}
      <FirstPage key={cv.mark} {...{ cv, open, old }} />
      <SentFile {...{ cv, open, off }} />
      <UsedBy used={cv.usedBy} />
    </Page>
  );
}
