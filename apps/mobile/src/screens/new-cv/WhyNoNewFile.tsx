import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useTranslation } from "react-i18next";
import type { NewCvTold } from "../../jobs/new-cv.ts";
import { Button } from "../../parts/Button.tsx";
import { Words } from "../../parts/Words.tsx";
import type { Screens } from "../../screens.ts";
import { WhyNot } from "../cv/FileParts.tsx";
import { whyNoNewFile } from "./new-cv-words.ts";

/** Why the computer did not take the file. No phone makes text of a scan, so that one has another way
 * on beside it. */
export function WhyNoNewFile({ told }: { readonly told: NewCvTold | undefined }) {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  const why = whyNoNewFile(t, told);
  if (why === undefined) return null;
  return (
    <>
      <WhyNot text={why} stopped={told === "fileStopped"} />
      {told === "filePictures" ? (
        <>
          <Words>{t("newCv.byHand")}</Words>
          <Button label={t("cvs.openProfile")} onPress={() => navigation.navigate("profile")} />
        </>
      ) : null}
    </>
  );
}
