import Plus from "lucide-react-native/icons/plus";
import { CardRow } from "./LinkRow.tsx";
import { Icon } from "./Icon.tsx";
import { Words } from "./Words.tsx";

interface AddRowProps {
  readonly label: string;
  /** What it adds to, for a screen reader, where the label alone does not say. */
  readonly hint?: string;
  readonly off?: boolean;
  readonly onPress: () => void;
}

/** The last row of a card, which adds another one. */
export function AddRow({ label, hint, off = false, onPress }: AddRowProps) {
  return (
    <CardRow hint={hint} disabled={off} onPress={onPress}>
      <Icon icon={Plus} tone="link" />
      <Words tone="link" weight="strong">
        {label}
      </Words>
    </CardRow>
  );
}
