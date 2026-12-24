import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Screens } from "../app.tsx";
import { choiceOf, type Fit } from "../jobs/fit-choice.ts";
import { languageChoices, languagesWith } from "../language-choices.ts";
import { Field } from "../parts/Field.tsx";
import { Words } from "../parts/Words.tsx";
import { useColours, useLanguage } from "../theme/look.tsx";
import { HAIRLINE, SPACE, WIDEST } from "../theme/tokens.ts";
import { useJob } from "../use.ts";
import { Choice } from "./Choice.tsx";

const IN_THE_MIDDLE = { width: "100%", maxWidth: WIDEST, alignSelf: "center" } as const;

function Line() {
  const colours = useColours();
  return <View style={{ height: HAIRLINE, backgroundColor: colours.line }} />;
}

interface FoundProps {
  readonly fit: Fit;
  readonly chosen: string;
  readonly typed: string;
  readonly onPick: (code: string) => void;
}

/** The languages whose name holds what the person typed. */
function Found({ fit, chosen, typed, onPick }: FoundProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const colours = useColours();
  const { bottom } = useSafeAreaInsets();
  const { language: posting, cvs } = fit;
  const choices = useMemo(
    () => languageChoices([posting, ...cvs.map((cv) => cv.language)], language),
    [posting, cvs, language],
  );
  return (
    <FlatList
      data={languagesWith(choices, typed)}
      keyExtractor={({ code }) => code}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
      initialNumToRender={20}
      style={{ backgroundColor: colours.raised }}
      contentContainerStyle={{ ...IN_THE_MIDDLE, paddingBottom: bottom + SPACE.xl }}
      ItemSeparatorComponent={Line}
      ListEmptyComponent={
        <View style={{ padding: SPACE.l }}>
          <Words tone="inkMuted">{t("picker.none")}</Words>
        </View>
      }
      renderItem={({ item: { code, name } }) => (
        <Choice
          label={name}
          note={code === posting ? t("fit.postingLanguage") : undefined}
          chosen={code === chosen}
          onChoose={() => onPick(code)}
        />
      )}
    />
  );
}

/** Every language the agent can apply in, the posting's and those of the person's CVs first. */
export function Languages({ route, navigation }: NativeStackScreenProps<Screens, "languages">) {
  const { t } = useTranslation();
  const { job, open, picked } = useJob(route.params.application);
  const [typed, setTyped] = useState("");
  const fit = job?.fit ?? undefined;
  const over = fit === undefined;
  // The computer asks for no choice any more, which the application then says.
  useEffect(() => {
    if (over && navigation.isFocused()) navigation.goBack();
  }, [over, navigation]);
  if (over) return <View style={{ flex: 1 }} />;
  const pick = (language: string) => {
    open.pick({ language });
    navigation.goBack();
  };
  return (
    <View style={{ flex: 1 }}>
      <View style={{ ...IN_THE_MIDDLE, padding: SPACE.l }}>
        <Field
          short
          label={t("picker.search")}
          placeholder={t("picker.search")}
          autoCorrect={false}
          value={typed}
          onChange={setTyped}
        />
      </View>
      <Line />
      <Found {...{ fit, typed }} chosen={choiceOf(fit, picked).language} onPick={pick} />
    </View>
  );
}
