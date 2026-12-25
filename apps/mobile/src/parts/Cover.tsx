import { useEffect, useState } from "react";
import { AppState, Platform, StyleSheet, View } from "react-native";
import { useColours } from "../theme/look.tsx";
import { Mark } from "./Mark.tsx";

/** Whether an iPhone is taking the app from the front. It tells the app before it takes a picture. */
function useLeaving(): boolean {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (Platform.OS !== "ios") return undefined;
    const watching = AppState.addEventListener("change", (state) => setLeaving(state !== "active"));
    return () => watching.remove();
  }, []);
  return leaving;
}

/** Lies over the applications in the picture an iPhone keeps for its app switcher. A sheet lies over
 * the whole app, so it has its own. Android takes no picture (native-code.ts). */
export function Cover() {
  const colours = useColours();
  if (!useLeaving()) return null;
  return (
    <View
      style={{
        ...StyleSheet.absoluteFill,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colours.surface,
      }}
    >
      <Mark />
    </View>
  );
}
