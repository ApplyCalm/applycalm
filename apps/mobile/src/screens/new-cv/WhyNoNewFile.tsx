import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useTranslation } from "react-i18next";
import type { NewCvTold } from "../../jobs/new-cv.ts";
import { Button } from "../../parts/Button.tsx";
import { Words } from "../../parts/Words.tsx";
import type { Screens } from "../../screens.ts";
import { WhyNot } from "../cv/FileParts.tsx";
import { whyNoNewFile } from "./new-cv-words.ts";

interface ToldProps {
  readonly told: NewCvTold | undefined;
}

/** Why the computer did not take the file. */
export function WhyNoNewFile({ told }: ToldProps) {
  const { t } = useTranslation();
  const why = whyNoNewFile(t, told);
  return why === undefined ? null : <WhyNot text={why} stopped={told === "fileStopped"} />;
}

/** Another way on for a person whose only file is a scan, since no phone makes text of one. */
export function ByHand({ told }: ToldProps) {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  if (told !== "filePictures") return null;
  return (
    <>
      <Words>{t("newCv.byHand")}</Words>
      <Button label={t("cvs.openProfile")} onPress={() => navigation.navigate("profile")} />
    </>
  );
}
