import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";
import { Rows } from "../../parts/Rows.tsx";
import { Sheet } from "../../parts/Sheet.tsx";
import { SheetTitle } from "../../parts/SheetTitle.tsx";
import { useLanguage } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { Choice } from "../Choice.tsx";
import { SheetCancel, SheetHead } from "../live/sheet-ends.tsx";
import { countOf } from "./counted.ts";
import type { Chosen, OtherStatus, othersOf } from "./rows.ts";
import { STATUS_MARKS } from "./status-marks.ts";
import { statusWords } from "./status-words.ts";

interface StatusSheetProps {
  readonly others: ReturnType<typeof othersOf>;
  readonly chosen: Chosen;
  readonly onChoose: (status: OtherStatus) => void;
  readonly onClose: () => void;
}

/** The statuses that have no chip of their own. */
export function StatusSheet({ others, chosen, onChoose, onClose }: StatusSheetProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const title = t("applications.moreTitle");
  return (
    <Sheet onClose={onClose}>
      <ScrollView alwaysBounceVertical={false} style={{ flexGrow: 0, flexShrink: 1 }}>
        <SheetHead>
          <SheetTitle>{title}</SheetTitle>
        </SheetHead>
        <View accessibilityRole="radiogroup" accessibilityLabel={title}>
          <Rows inset={SPACE.xl}>
            {others.map(({ status, count }) => (
              <Choice
                key={status}
                label={statusWords(t)[status]}
                mark={STATUS_MARKS[status]}
                count={countOf(t, count, language)}
                chosen={status === chosen}
                inset={SPACE.xl}
                onChoose={() => onChoose(status)}
              />
            ))}
          </Rows>
        </View>
        <SheetCancel onClose={onClose} />
      </ScrollView>
    </Sheet>
  );
}
