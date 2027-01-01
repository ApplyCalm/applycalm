import { atWorkIn } from "@applycalm/core/phone-link/lock-screen";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { LinePress } from "../jobs/line-presses.ts";
import { Button } from "../parts/Button.tsx";
import { Card } from "../parts/Card.tsx";
import { IconButton } from "../parts/IconButton.tsx";
import { Marked } from "../parts/Marked.tsx";
import { Rows } from "../parts/Rows.tsx";
import { Words } from "../parts/Words.tsx";
import { SPACE } from "../theme/tokens.ts";
import { ApplicationRow, useAfterInitial } from "./ApplicationRow.tsx";
import {
  type Line,
  limitsIn,
  lineRows,
  stillOpen,
  waitsUntilContinue,
} from "@applycalm/core/phone-side/line-rows";
import { LimitNote } from "./LimitNote.tsx";
import { WAITS } from "./applications/status-marks.ts";
import { reasonOf } from "./line-words.ts";
import { LineSheet } from "./LineSheet.tsx";
import { WorkingRow } from "./WorkingRow.tsx";

interface LineCardProps {
  readonly line: Line;
  /** Nothing can be pressed: the list is old, or another press is under way. */
  readonly off: boolean;
  readonly onPress: (press: LinePress) => void;
}

/** Why entries that wait for the person's Continue do not start, with the way on. */
function AfterRestart({ off, onPress }: Pick<LineCardProps, "off" | "onPress">) {
  const { t } = useTranslation();
  return (
    <View style={{ gap: SPACE.l, padding: SPACE.l }}>
      <Words>{t("line.afterRestart")}</Words>
      <Button
        kind="main"
        label={t("line.goOn")}
        disabled={off}
        onPress={() => onPress({ name: "goOnWithLine" })}
      />
    </View>
  );
}

/** The applications that wait for the agent, the next to start first, under those it works on. */
export function LineCard({ line, off, onPress }: LineCardProps) {
  const { t } = useTranslation();
  const inset = useAfterInitial();
  const [open, setOpen] = useState<string>();
  const rows = lineRows(line);
  const limits = limitsIn(line);
  // The one the sheet is about can start or leave meanwhile.
  const still = stillOpen(line, open);
  if (still !== open) setOpen(still);
  const shown = rows.find(({ application }) => application === still);
  return (
    <>
      <Card title={t("line.title")}>
        {waitsUntilContinue(line) ? <AfterRestart {...{ off, onPress }} /> : null}
        {rows.every(({ room }) => room) ? null : (
          <View style={{ padding: SPACE.l }}>
            <Words size="small" tone="inkMuted">
              {t("needs.noRoom")}
            </Words>
          </View>
        )}
        {limits.length === 0 ? null : (
          <View style={{ padding: SPACE.l }}>
            <LimitNote limits={limits} />
          </View>
        )}
        <View>
          <Rows inset={inset}>
            {atWorkIn(line).map((one) => (
              <WorkingRow key={one.application} of={one} working />
            ))}
            {rows.map((row) => (
              <ApplicationRow
                key={row.application}
                of={row}
                button={
                  <IconButton
                    icon={Ellipsis}
                    label={t("needs.change", {
                      role: row.role ?? row.company ?? t("needs.newApplication"),
                    })}
                    onPress={() => setOpen(row.application)}
                  />
                }
              >
                <Marked {...WAITS} text={reasonOf(t, row)} state />
              </ApplicationRow>
            ))}
          </Rows>
        </View>
      </Card>
      {shown === undefined ? null : (
        <LineSheet row={shown} {...{ off, onPress }} onClose={() => setOpen(undefined)} />
      )}
    </>
  );
}
