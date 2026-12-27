import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMemo } from "react";
import { View } from "react-native";
import { typing } from "../jobs/cv-draft.ts";
import { languageChoices, languagesWith } from "../language-choices.ts";
import type { Screens } from "../screens.ts";
import { useLanguage } from "../theme/look.tsx";
import { useDraft } from "./cv/use-draft.ts";
import { SearchList } from "./SearchList.tsx";

/** Every language a CV can be in, the one it has first. */
export function CvLanguage({ route, navigation }: NativeStackScreenProps<Screens, "cvLanguage">) {
  const language = useLanguage();
  const { draft, open } = useDraft(route.params.id, navigation);
  const own = draft?.base.language ?? "";
  const choices = useMemo(() => languageChoices([own], language), [own, language]);
  if (draft === undefined) return <View style={{ flex: 1 }} />;
  const pick = (code: string) => {
    open.write(typing(draft, { language: code }));
    navigation.goBack();
  };
  const found = (typed: string) =>
    languagesWith(choices, typed).map(({ code, name }) => ({ id: code, label: name }));
  return <SearchList {...{ found }} chosen={draft.form.language} onPick={pick} />;
}
