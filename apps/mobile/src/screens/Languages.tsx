import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Screens } from "../screens.ts";
import { choiceOf, type Fit } from "../jobs/fit-choice.ts";
import { languageChoices, languagesWith } from "../language-choices.ts";
import { Outside } from "../parts/Outside.tsx";
import { Search } from "../parts/Search.tsx";
import { Words } from "../parts/Words.tsx";
import { useColours, useLanguage } from "../theme/look.tsx";
import { CORNER, HAIRLINE, SPACE, WIDEST } from "../theme/tokens.ts";
import { useJob } from "../use.ts";
import { Choice } from "./Choice.tsx";

const IN_THE_MIDDLE = { width: "100%", maxWidth: WIDEST, alignSelf: "center" } as const;

function Line({ shown = true }: { readonly shown?: boolean }) {
  const colours = useColours();
  return <View style={{ height: HAIRLINE, backgroundColor: shown ? colours.line : undefined }} />;
}

/** The line between two rows, which starts where their words do. */
function Between() {
  const colours = useColours();
  return (
    <View style={{ paddingStart: SPACE.l, backgroundColor: colours.raised }}>
      <Line />
    </View>
  );
}

interface EndsProps {
  readonly first: boolean;
  readonly last: boolean;
  readonly children: ReactNode;
}

/** Rounds the ends of the list, whose rows are drawn one by one, to a card's corners. */
function Ends({ first, last, children }: EndsProps) {
  const top = first ? CORNER.card : 0;
  const bottom = last ? CORNER.card : 0;
  return (
    <View
      style={{
        overflow: "hidden",
        borderTopStartRadius: top,
        borderTopEndRadius: top,
        borderBottomStartRadius: bottom,
        borderBottomEndRadius: bottom,
      }}
    >
      {children}
    </View>
  );
}

interface FoundProps {
  readonly fit: Fit;
  readonly chosen: string;
  readonly typed: string;
  readonly onPick: (code: string) => void;
  readonly onScroll: (scrolled: boolean) => void;
}

/** The languages whose name holds what the person typed. */
function Found({ fit, chosen, typed, onPick, onScroll }: FoundProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { bottom } = useSafeAreaInsets();
  const { language: posting, cvs } = fit;
  const choices = useMemo(
    () => languageChoices([posting, ...cvs.map((cv) => cv.language)], language),
    [posting, cvs, language],
  );
  const found = languagesWith(choices, typed);
  return (
    <FlatList
      data={found}
      keyExtractor={({ code }) => code}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
      initialNumToRender={20}
      scrollEventThrottle={16}
      onScroll={({ nativeEvent }) => onScroll(nativeEvent.contentOffset.y > 0)}
      contentContainerStyle={{
        ...IN_THE_MIDDLE,
        paddingHorizontal: SPACE.l,
        paddingBottom: bottom + SPACE.xl,
      }}
      ItemSeparatorComponent={Between}
      ListEmptyComponent={
        <Outside>
          <Words tone="inkMuted">{t("picker.none")}</Words>
        </Outside>
      }
      renderItem={({ item: { code, name }, index }) => (
        <Ends first={index === 0} last={index === found.length - 1}>
          <Choice
            label={name}
            note={code === posting ? t("fit.postingLanguage") : undefined}
            chosen={code === chosen}
            onChoose={() => onPick(code)}
          />
        </Ends>
      )}
    />
  );
}

/** Every language the agent can apply in, the posting's and those of the person's CVs first. */
export function Languages({ route, navigation }: NativeStackScreenProps<Screens, "languages">) {
  const { t } = useTranslation();
  const { job, open, picked } = useJob(route.params.application);
  const [typed, setTyped] = useState("");
  const [scrolled, setScrolled] = useState(false);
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
        <Search label={t("picker.search")} value={typed} onChange={setTyped} />
      </View>
      {/* It says that rows go on under the search. */}
      <Line shown={scrolled} />
      <Found
        {...{ fit, typed }}
        chosen={choiceOf(fit, picked).language}
        onPick={pick}
        onScroll={setScrolled}
      />
    </View>
  );
}
