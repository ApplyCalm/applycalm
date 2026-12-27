import Ellipsis from "lucide-react-native/icons/ellipsis";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, View } from "react-native";
import { movedBy } from "../../jobs/cv-draft.ts";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { Icon } from "../../parts/Icon.tsx";
import { Said } from "../../parts/Said.tsx";
import { Sheet } from "../../parts/Sheet.tsx";
import { SheetTitle } from "../../parts/SheetTitle.tsx";
import { Words } from "../../parts/Words.tsx";
import { useBeside, useColours } from "../../theme/look.tsx";
import { SPACE, TOUCH } from "../../theme/tokens.ts";
import { SheetCancel, SheetHead } from "../live/sheet-ends.tsx";

export interface Ordered {
  readonly id: string;
  readonly name: string;
  readonly note?: string;
}

interface OrderProps {
  readonly rows: readonly Ordered[];
  readonly off: boolean;
  readonly onOrder: (ids: readonly string[]) => void;
  /** Takes a row off the CV. Undefined where only the order can change. */
  readonly onRemove?: (id: string) => void;
}

function Row({ row, onPress }: { readonly row: Ordered; readonly onPress: () => void }) {
  const { t } = useTranslation();
  const colours = useColours();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={t("cvs.moveHint")}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: TOUCH,
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE.m,
        paddingHorizontal: SPACE.l,
        paddingVertical: SPACE.m,
        backgroundColor: pressed ? colours.lit : undefined,
      })}
    >
      <View style={{ flexGrow: 1, flexShrink: 1 }}>
        <Words>{row.name}</Words>
        {row.note === undefined ? null : (
          <Words size="small" tone="inkMuted">
            {row.note}
          </Words>
        )}
      </View>
      <Icon icon={Ellipsis} />
    </Pressable>
  );
}

interface RowSheetProps extends OrderProps {
  readonly row: Ordered;
  readonly onClose: () => void;
}

/** What the person can do with one row. It stays for one step after another. */
function RowSheet({ rows, row, off, onOrder, onRemove, onClose }: RowSheetProps) {
  const { t } = useTranslation();
  // Huge text leaves no room over the buttons for a fixed title and Done, so all of it scrolls.
  const roomy = useBeside() === "row";
  const ids = rows.map(({ id }) => id);
  const at = ids.indexOf(row.id);
  const first = at === 0;
  const title = (
    <SheetHead>
      <SheetTitle>{row.name}</SheetTitle>
      <Said tone="inkMuted">{t("cvs.place", { place: at + 1, total: ids.length })}</Said>
    </SheetHead>
  );
  const done = <SheetCancel label={t("needs.done")} onClose={onClose} />;
  return (
    <Sheet onClose={onClose}>
      {roomy ? title : null}
      <ScrollView alwaysBounceVertical={false} style={{ flexGrow: 0, flexShrink: 1 }}>
        {roomy ? null : title}
        <View style={{ gap: SPACE.m, padding: SPACE.xl, paddingVertical: SPACE.l }}>
          <Button
            label={t("cvs.moveTop")}
            disabled={off || first}
            onPress={() => onOrder([row.id, ...ids.filter((id) => id !== row.id)])}
          />
          <Button
            label={t("needs.moveUp")}
            disabled={off || first}
            onPress={() => onOrder(movedBy(ids, row.id, -1))}
          />
          <Button
            label={t("needs.moveDown")}
            disabled={off || at === ids.length - 1}
            onPress={() => onOrder(movedBy(ids, row.id, 1))}
          />
          {onRemove === undefined ? null : (
            <Button
              label={t("cvs.takeOff")}
              disabled={off}
              onPress={() => {
                onClose();
                onRemove(row.id);
              }}
            />
          )}
        </View>
        {roomy ? null : done}
      </ScrollView>
      {roomy ? done : null}
    </Sheet>
  );
}

interface OrderCardProps extends OrderProps {
  readonly title?: string;
  readonly note: string;
  /** What stands in the card with no row. */
  readonly none: string;
  /** A row of its own at the end. */
  readonly children?: ReactNode;
}

/** Rows in the order they print. A press on one opens what moves it. */
export function OrderCard({ title, note, none, children, ...order }: OrderCardProps) {
  const [open, setOpen] = useState<string>();
  const row = order.rows.find(({ id }) => id === open);
  return (
    <>
      <Card {...(title === undefined ? {} : { title })} note={note}>
        {order.rows.length === 0 ? (
          <View style={{ padding: SPACE.l }}>
            <Words tone="inkMuted">{none}</Words>
          </View>
        ) : null}
        {order.rows.map((one) => (
          <Row key={one.id} row={one} onPress={() => setOpen(one.id)} />
        ))}
        {children}
      </Card>
      {row === undefined ? null : (
        <RowSheet {...order} row={row} onClose={() => setOpen(undefined)} />
      )}
    </>
  );
}
