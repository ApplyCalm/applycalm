import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Outside } from "../parts/Outside.tsx";
import { Search } from "../parts/Search.tsx";
import { Words } from "../parts/Words.tsx";
import { useColours } from "../theme/look.tsx";
import { CORNER, HAIRLINE, SPACE, WIDEST } from "../theme/tokens.ts";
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

export interface Item {
  readonly id: string;
  readonly label: string;
  /** Quiet words under it. */
  readonly note?: string | undefined;
}

interface SearchListProps {
  /** The rows that fit what the person typed. */
  readonly found: (typed: string) => readonly Item[];
  readonly chosen?: string;
  readonly onPick: (id: string) => void;
}

/** A long list to pick one of, with a search over it that stays while the rows scroll. */
export function SearchList({ found, chosen, onPick }: SearchListProps) {
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  const [typed, setTyped] = useState("");
  const [scrolled, setScrolled] = useState(false);
  const rows = found(typed);
  return (
    <View style={{ flex: 1 }}>
      <View style={{ ...IN_THE_MIDDLE, padding: SPACE.l }}>
        <Search label={t("picker.search")} value={typed} onChange={setTyped} />
      </View>
      {/* It says that rows go on under the search. */}
      <Line shown={scrolled} />
      <FlatList
        data={rows}
        keyExtractor={({ id }) => id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        initialNumToRender={20}
        scrollEventThrottle={16}
        onScroll={({ nativeEvent }) => setScrolled(nativeEvent.contentOffset.y > 0)}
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
        renderItem={({ item: { id, label, note }, index }) => (
          <Ends first={index === 0} last={index === rows.length - 1}>
            <Choice {...{ label, note }} chosen={id === chosen} onChoose={() => onPick(id)} />
          </Ends>
        )}
      />
    </View>
  );
}
