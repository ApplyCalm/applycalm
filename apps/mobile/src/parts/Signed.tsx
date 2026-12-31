import CircleAlert from "lucide-react-native/icons/circle-alert";
import { View } from "react-native";
import { useBeside } from "../theme/look.tsx";
import { SPACE } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import { Said } from "./Said.tsx";
import { Spinner } from "./Spinner.tsx";

interface SignedProps {
  /** What the words tell: something goes on, or the person has to do something about it. */
  readonly sign: "busy" | "attention";
  readonly children: string;
}

/** Words that come up by themselves under a card, behind the sign for what they tell. */
export function Signed({ sign, children }: SignedProps) {
  const beside = useBeside();
  const busy = sign === "busy";
  return (
    <View style={{ flexDirection: beside, alignItems: "flex-start", gap: SPACE.s }}>
      {busy ? (
        <Spinner tone="inkMuted" before="meta" />
      ) : (
        <Icon icon={CircleAlert} tone="attention" before={beside === "row" ? "body" : undefined} />
      )}
      <Said
        {...(busy ? { size: "meta", tone: "inkMuted" } : { tone: "attention" })}
        fills={beside === "row"}
      >
        {children}
      </Said>
    </View>
  );
}
