import { useTranslation } from "react-i18next";
import { Words } from "../../parts/Words.tsx";
import { makesNew } from "./makes-new.ts";
import { NewCvButton } from "./NewCvButton.tsx";

/** How an application without a CV gets one: by the button, or on a computer from before it. */
export function AddCv() {
  const { t } = useTranslation();
  return makesNew() ? <NewCvButton /> : <Words>{t("cvs.addThere")}</Words>;
}
