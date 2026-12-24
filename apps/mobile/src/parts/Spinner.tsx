import { ActivityIndicator } from "react-native";
import { useBeside, useColours } from "../theme/look.tsx";

/** The phone's own sign that something goes on, larger beside huge text. */
export function Spinner() {
  const colours = useColours();
  return (
    <ActivityIndicator color={colours.inkMuted} size={useBeside() === "row" ? "small" : "large"} />
  );
}
