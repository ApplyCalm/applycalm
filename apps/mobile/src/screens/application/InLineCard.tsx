import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { Marked } from "../../parts/Marked.tsx";
import { Words } from "../../parts/Words.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { useLink } from "../../use.ts";
import { LimitNote } from "../LimitNote.tsx";
import { type LineRow, lineRows } from "@applycalm/core/phone-side/line-rows";
import { WAITS } from "../applications/status-marks.ts";
import { reasonOf, startOf } from "../line-words.ts";
import type { CardOf } from "./card.ts";

/** Where the application stands in the line. The list tells of it, and can come after the job. */
function useLineRow(application: string): LineRow | undefined {
  const view = useLink();
  const line = view.state === "paired" ? view.line : undefined;
  return line && lineRows(line).find((row) => row.application === application);
}

/** The next turn waits in the line for the agent at work. The person can start it now or take it
 * out. */
export function InLineCard({ job: { application }, open, off }: CardOf) {
  const { t } = useTranslation();
  const row = useLineRow(application);
  return (
    <Card>
      <View style={{ gap: SPACE.l, padding: SPACE.l }}>
        <Marked {...WAITS} size="body" text={row ? reasonOf(t, row) : t("line.waits")} />
        {row?.room === false ? <Words tone="inkMuted">{t("needs.noRoom")}</Words> : null}
        {row?.says.kind === "waitsForLimit" && row.rests ? (
          <LimitNote limits={[row.rests]} />
        ) : null}
        <View style={{ gap: SPACE.m }}>
          {/* The first in the line starts by itself, so nothing is offered for it. */}
          {row?.room === true && row.starts === undefined ? null : (
            <Button
              label={startOf(t, row?.starts)}
              disabled={off || row?.starts === undefined}
              onPress={() => void open.press({ name: "startWaiting", input: application })}
            />
          )}
          <Button
            label={t("line.remove")}
            disabled={off}
            onPress={() =>
              void open.press({ name: "stopJob", input: { application, inLine: true } })
            }
          />
        </View>
      </View>
    </Card>
  );
}
