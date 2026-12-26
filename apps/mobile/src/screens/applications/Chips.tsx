import ChevronDown from "lucide-react-native/icons/chevron-down";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView } from "react-native";
import { Chip } from "../../parts/Chip.tsx";
import { useLanguage } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { counted } from "./counted.ts";
import { type Choice, type Chosen, countsOf, othersOf, type Row } from "./rows.ts";
import { StatusSheet } from "./StatusSheet.tsx";
import { statusWords } from "./status-words.ts";

const CHOICES = ["all", "needsYou", "working", "sent"] as const;
const words = (t: TFunction): Readonly<Record<Choice, string>> => ({
  all: t("applications.all"),
  needsYou: t("status.needsYou"),
  working: t("applications.working"),
  sent: t("applications.sent"),
});

interface ChipsProps {
  readonly rows: readonly Row[];
  readonly chosen: Chosen;
  readonly onChoose: (next: Chosen) => void;
}

/** Which applications the list shows. The line scrolls on under both edges of the page. */
export function Chips({ rows, chosen, onChoose }: ChipsProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const language = useLanguage();
  const counts = countsOf(rows);
  const others = othersOf(rows, chosen);
  const labelOf = (choice: Choice) =>
    counted(words(t)[choice], choice === "all" ? 0 : counts[choice], language);
  const other = others.find(({ status }) => status === chosen);
  const behindMore =
    others.length === 0 ? null : (
      <Chip
        key="more"
        label={
          other === undefined
            ? t("applications.more")
            : counted(statusWords(t)[other.status], other.count, language)
        }
        chosen={other !== undefined}
        opens={ChevronDown}
        onPress={() => setOpen(true)}
      />
    );
  const chips = CHOICES.map((choice) => (
    <Chip
      key={choice}
      label={labelOf(choice)}
      chosen={choice === chosen}
      onPress={() => onChoose(choice)}
    />
  ));
  // A chosen status stands after All, and the new key puts the line back at its start, so the
  // choice is in sight. Scrolling to it goes to the wrong side in Arabic on Android.
  return (
    <>
      <ScrollView
        key={other === undefined ? "choices" : "status"}
        horizontal
        accessibilityRole="radiogroup"
        accessibilityLabel={t("applications.show")}
        keyboardShouldPersistTaps="handled"
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0, marginHorizontal: -SPACE.l }}
        contentContainerStyle={{ gap: SPACE.s, paddingHorizontal: SPACE.l }}
      >
        {other === undefined ? [...chips, behindMore] : [chips[0], behindMore, ...chips.slice(1)]}
      </ScrollView>
      {open ? (
        <StatusSheet
          others={others}
          chosen={chosen}
          onClose={() => setOpen(false)}
          onChoose={(next) => {
            setOpen(false);
            onChoose(next);
          }}
        />
      ) : null}
    </>
  );
}
