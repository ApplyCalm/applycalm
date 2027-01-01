import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";
import type { LinePress } from "../jobs/line-presses.ts";
import { Button } from "../parts/Button.tsx";
import { Said } from "../parts/Said.tsx";
import { Sheet } from "../parts/Sheet.tsx";
import { SheetTitle } from "../parts/SheetTitle.tsx";
import { Words } from "../parts/Words.tsx";
import { useBeside } from "../theme/look.tsx";
import { SPACE } from "../theme/tokens.ts";
import type { LineRow, Step } from "@applycalm/core/phone-side/line-rows";
import { reasonOf, startOf } from "./line-words.ts";
import { SheetCancel, SheetHead } from "./live/sheet-ends.tsx";

interface LineSheetProps {
  readonly row: LineRow;
  readonly off: boolean;
  readonly onPress: (press: LinePress) => void;
  readonly onClose: () => void;
}

/** What the person can do with one application in the line. It stays for one step after another. */
export function LineSheet({ row, off, onPress, onClose }: LineSheetProps) {
  const { t } = useTranslation();
  // Huge text leaves no room over the buttons for a fixed title and Done, so all of it scrolls.
  const roomy = useBeside() === "row";
  const { application, company, role, room, up, down, starts } = row;
  const move = (step: Step | undefined) => () => {
    if (step !== undefined) onPress({ name: "moveInLine", input: { application, ...step } });
  };
  const last = (press: LinePress) => () => {
    onClose();
    onPress(press);
  };
  const title = (
    <SheetHead>
      <View>
        <SheetTitle>{role ?? company ?? t("needs.newApplication")}</SheetTitle>
        {role === null || company === null ? null : <Words tone="inkMuted">{company}</Words>}
      </View>
      <Said>{reasonOf(t, row)}</Said>
    </SheetHead>
  );
  const done = <SheetCancel label={t("needs.done")} onClose={onClose} />;
  return (
    <Sheet onClose={onClose}>
      {roomy ? title : null}
      <ScrollView alwaysBounceVertical={false} style={{ flexGrow: 0, flexShrink: 1 }}>
        {roomy ? null : title}
        <View style={{ gap: SPACE.m, padding: SPACE.xl, paddingVertical: SPACE.l }}>
          {/* The first in the line starts by itself, so nothing is offered for it. */}
          {room && starts === undefined ? null : (
            <Button
              label={startOf(t, starts)}
              disabled={off || starts === undefined}
              onPress={last({ name: "startWaiting", input: application })}
            />
          )}
          <Button label={t("needs.moveUp")} disabled={off || up === undefined} onPress={move(up)} />
          <Button
            label={t("needs.moveDown")}
            disabled={off || down === undefined}
            onPress={move(down)}
          />
          <Button
            label={t("line.remove")}
            disabled={off}
            onPress={last({ name: "stopJob", input: { application, inLine: true } })}
          />
        </View>
        {roomy ? null : done}
      </ScrollView>
      {roomy ? done : null}
    </Sheet>
  );
}
