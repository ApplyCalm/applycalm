import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { FlatList, View } from "react-native";
import { rowsOf } from "../../live/list-rows.ts";
import type { List } from "../../live/page-shown.ts";
import { Button } from "../../parts/Button.tsx";
import { Field } from "../../parts/Field.tsx";
import { Words } from "../../parts/Words.tsx";
import { useColours } from "../../theme/look.tsx";
import { HAIRLINE, SPACE } from "../../theme/tokens.ts";
import { Choice } from "../Choice.tsx";

interface ListChoicesProps {
  readonly list: List;
  readonly onPick: (option: number) => void;
  readonly onClose: () => void;
}

function Line() {
  const colours = useColours();
  return <View style={{ height: HAIRLINE, backgroundColor: colours.line }} />;
}

interface OptionsProps {
  readonly rows: ReturnType<typeof rowsOf>;
  readonly onPick: (option: number) => void;
}

function Options({ rows, onPick }: OptionsProps) {
  const { t } = useTranslation();
  return (
    <FlatList
      accessibilityRole="radiogroup"
      data={rows}
      keyExtractor={(row, at) => ("heading" in row ? `${at} ${row.heading}` : `${row.at}`)}
      keyboardShouldPersistTaps="handled"
      // The keyboard covers the end of the list, so a drag along it closes the keyboard.
      keyboardDismissMode="on-drag"
      alwaysBounceVertical={false}
      initialNumToRender={20}
      style={{ flexGrow: 0, flexShrink: 1 }}
      ItemSeparatorComponent={Line}
      ListEmptyComponent={
        <View style={{ padding: SPACE.l }}>
          <Words tone="inkMuted">{t("picker.none")}</Words>
        </View>
      }
      renderItem={({ item }) =>
        "heading" in item ? (
          <View style={{ paddingHorizontal: SPACE.l, paddingTop: SPACE.l, paddingBottom: SPACE.s }}>
            <Words size="small" weight="medium" tone="inkMuted" heading>
              {item.heading}
            </Words>
          </View>
        ) : (
          <Choice
            label={item.label}
            chosen={item.chosen}
            disabled={item.disabled}
            onChoose={() => onPick(item.at)}
          />
        )
      }
    />
  );
}

/** The options of a list the person opened in the page, which no picture shows. */
export function ListChoices({ list, onPick, onClose }: ListChoicesProps) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState("");
  const rows = useMemo(() => rowsOf(list, typed), [list, typed]);
  return (
    <>
      <View style={{ gap: SPACE.m, padding: SPACE.l }}>
        <Words size="heading" weight="medium" heading>
          {t("live.list.title")}
        </Words>
        <Field
          short
          label={t("picker.search")}
          placeholder={t("picker.search")}
          autoCorrect={false}
          value={typed}
          onChange={setTyped}
        />
        {list.cut ? (
          <Words size="small" tone="inkMuted">
            {t("live.list.cut")}
          </Words>
        ) : null}
      </View>
      <Line />
      <Options rows={rows} onPick={onPick} />
      <Line />
      <View style={{ padding: SPACE.l }}>
        <Button label={t("action.cancel")} onPress={onClose} />
      </View>
    </>
  );
}
