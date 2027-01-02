import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useTranslation } from "react-i18next";
import { Button } from "../../parts/Button.tsx";
import type { Screens } from "../../screens.ts";
import { makesNew } from "./makes-new.ts";

/** The way to a new CV where the person has none, with a computer that makes one from a file. */
export function NewCvButton() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  if (!makesNew()) return null;
  return (
    <Button kind="main" label={t("newCv.open")} onPress={() => navigation.navigate("newCv")} />
  );
}
