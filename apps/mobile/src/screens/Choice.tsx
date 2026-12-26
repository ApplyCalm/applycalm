import Check from "lucide-react-native/icons/check";
import { Pressable, View } from "react-native";
import { Icon } from "../parts/Icon.tsx";
import type { Mark } from "../parts/Marked.tsx";
import { Words } from "../parts/Words.tsx";
import { useBeside, useColours } from "../theme/look.tsx";
import { OFF, SPACE, TOUCH } from "../theme/tokens.ts";

interface ChoiceProps {
  readonly label: string;
  /** Quiet words under it, which say more of the choice. */
  readonly note?: string | undefined;
  /** An icon before the label that says the same. */
  readonly mark?: Mark;
  /** A number at the row's end, and what a screen reader says for it after the label. */
  readonly count?: { readonly short: string; readonly spoken: string };
  readonly chosen: boolean;
  readonly disabled?: boolean;
  /** The room at its sides, where its heading does not stand at a card's. */
  readonly inset?: number;
  readonly onChoose: () => void;
}

type LabelProps = Pick<ChoiceProps, "label" | "note" | "mark" | "chosen">;

/** What the choice is, behind its icon, which stands over it once the text is huge. */
function Label({ label, note, mark, chosen }: LabelProps) {
  const beside = useBeside();
  const inRow = beside === "row";
  return (
    <View style={{ flexGrow: 1, flexShrink: 1, flexDirection: beside, gap: SPACE.m }}>
      {mark === undefined ? null : <Icon {...mark} before={inRow ? "body" : undefined} />}
      <View style={{ flexShrink: 1, ...(inRow ? { flexGrow: 1 } : {}) }}>
        <Words weight={chosen ? "strong" : "regular"}>{label}</Words>
        {note === undefined ? null : (
          <Words size="small" tone="inkMuted">
            {note}
          </Words>
        )}
      </View>
    </View>
  );
}

/** One of several choices in a card. The chosen one carries a tick. */
export function Choice(props: ChoiceProps) {
  const { count, chosen, disabled = false, inset = SPACE.l, onChoose } = props;
  const colours = useColours();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen, disabled }}
      disabled={disabled}
      onPress={onChoose}
      style={({ pressed }) => ({
        minHeight: TOUCH,
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE.m,
        paddingHorizontal: inset,
        paddingVertical: SPACE.m,
        backgroundColor: pressed ? colours.lit : colours.raised,
        opacity: disabled ? OFF : 1,
      })}
    >
      <Label {...props} />
      {chosen ? <Icon icon={Check} tone="link" /> : null}
      {count === undefined ? null : (
        <View style={{ flexShrink: 0 }}>
          <Words tone="inkMuted" accessibilityLabel={count.spoken}>
            {count.short}
          </Words>
        </View>
      )}
    </Pressable>
  );
}
