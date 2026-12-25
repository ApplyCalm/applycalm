import Ellipsis from "lucide-react-native/icons/ellipsis";
import Play from "lucide-react-native/icons/play";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { LinePress } from "../jobs/line-presses.ts";
import { Button } from "../parts/Button.tsx";
import { Card } from "../parts/Card.tsx";
import { IconButton } from "../parts/IconButton.tsx";
import { Marked } from "../parts/Marked.tsx";
import { Words } from "../parts/Words.tsx";
import { SPACE } from "../theme/tokens.ts";
import { ApplicationRow } from "./ApplicationRow.tsx";
import { type Line, lineRows, stillOpen, waitsUntilContinue } from "./line-rows.ts";
import { reasonOf, WAITS } from "./line-words.ts";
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
        icon={Play}
        label={t("line.goOn")}
        disabled={off}
        onPress={() => onPress({ name: "goOnWithLine" })}
      />
    </View>
  );
}

/** The applications that wait for the agent, the next to start first, under the one it works on. */
export function LineCard({ line, off, onPress }: LineCardProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<string>();
  const rows = lineRows(line);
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
        {line.running === null ? null : <WorkingRow of={line.running} working />}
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
            <Marked {...WAITS} text={reasonOf(t, row)} />
          </ApplicationRow>
        ))}
      </Card>
      {shown === undefined ? null : (
        <LineSheet row={shown} {...{ off, onPress }} onClose={() => setOpen(undefined)} />
      )}
    </>
  );
}
