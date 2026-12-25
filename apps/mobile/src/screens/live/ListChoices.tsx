import { type ReactElement, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { FlatList, View } from "react-native";
import { rowsOf } from "../../live/list-rows.ts";
import type { List } from "../../live/page-shown.ts";
import { Field } from "../../parts/Field.tsx";
import { SheetTitle } from "../../parts/SheetTitle.tsx";
import { Words } from "../../parts/Words.tsx";
import { useBeside } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { Choice } from "../Choice.tsx";
import { Hairline, SheetCancel, SheetHead } from "./sheet-ends.tsx";

interface ListChoicesProps {
  readonly list: List;
  readonly onPick: (option: number) => void;
  readonly onClose: () => void;
}

interface OptionsProps {
  readonly rows: ReturnType<typeof rowsOf>;
  readonly onPick: (option: number) => void;
  /** What scrolls with the rows, over them and under them, where huge text leaves little room. */
  readonly head: ReactElement | undefined;
  readonly foot: ReactElement | undefined;
}

function Options({ rows, onPick, head, foot }: OptionsProps) {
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
      ListHeaderComponent={head}
      ListFooterComponent={foot}
      ItemSeparatorComponent={Hairline}
      ListEmptyComponent={
        <View style={{ paddingHorizontal: SPACE.xl, paddingVertical: SPACE.l }}>
          <Words tone="inkMuted">{t("picker.none")}</Words>
        </View>
      }
      renderItem={({ item }) =>
        "heading" in item ? (
          <View
            style={{ paddingHorizontal: SPACE.xl, paddingTop: SPACE.l, paddingBottom: SPACE.s }}
          >
            <Words size="small" weight="medium" tone="inkMuted" heading>
              {item.heading}
            </Words>
          </View>
        ) : (
          <Choice
            label={item.label}
            chosen={item.chosen}
            disabled={item.disabled}
            inset={SPACE.xl}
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
  const roomy = useBeside() === "row";
  const title = (
    <>
      <SheetTitle>{t("live.list.title")}</SheetTitle>
      {list.cut ? (
        <Words size="small" tone="inkMuted">
          {t("live.list.cut")}
        </Words>
      ) : null}
    </>
  );
  const cancel = <SheetCancel onClose={onClose} />;
  return (
    <>
      <View style={{ gap: SPACE.m, padding: SPACE.xl, paddingBottom: SPACE.l }}>
        {roomy ? title : null}
        <Field
          short
          label={t("picker.search")}
          placeholder={t("picker.search")}
          autoCorrect={false}
          value={typed}
          onChange={setTyped}
        />
      </View>
      <Hairline />
      <Options
        {...{ rows, onPick }}
        head={roomy ? undefined : <SheetHead>{title}</SheetHead>}
        foot={roomy ? undefined : cancel}
      />
      {roomy ? cancel : null}
    </>
  );
}
