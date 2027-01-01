import { useIsFocused } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { Screens } from "../screens.ts";
import { choiceOf, type Fit } from "@applycalm/core/phone-side/fit-choice";
import { languageChoices, languagesWith } from "../language-choices.ts";
import { useLanguage } from "../theme/look.tsx";
import { useJob } from "../use.ts";
import { SearchList } from "./SearchList.tsx";

interface OfferedProps {
  readonly fit: Fit;
  readonly chosen: string;
  readonly onPick: (code: string) => void;
}

function Offered({ fit, chosen, onPick }: OfferedProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { language: posting, cvs } = fit;
  const choices = useMemo(
    () => languageChoices([posting, ...cvs.map((cv) => cv.language)], language),
    [posting, cvs, language],
  );
  const found = (typed: string) =>
    languagesWith(choices, typed).map(({ code, name }) => ({
      id: code,
      label: name,
      note: code === posting ? t("fit.postingLanguage") : undefined,
    }));
  return <SearchList {...{ found, chosen, onPick }} />;
}

/** Every language the agent can apply in, the posting's and those of the person's CVs first. */
export function Languages({ route, navigation }: NativeStackScreenProps<Screens, "languages">) {
  const { job, open, picked } = useJob(route.params.application);
  const fit = job?.fit ?? undefined;
  const over = fit === undefined;
  const focused = useIsFocused();
  // The computer asks for no choice any more, which the application then says.
  useEffect(() => {
    if (over && focused) navigation.goBack();
  }, [over, focused, navigation]);
  if (over) return <View style={{ flex: 1 }} />;
  const pick = (language: string) => {
    open.pick({ language });
    navigation.goBack();
  };
  return <Offered fit={fit} chosen={choiceOf(fit, picked).language} onPick={pick} />;
}
