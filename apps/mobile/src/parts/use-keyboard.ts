import { useEffect, useState } from "react";
import { Keyboard, Platform } from "react-native";

// An iPhone tells of the change as it begins, and Android once it is over.
const [SHOWS, HIDES] =
  Platform.OS === "ios"
    ? (["keyboardWillShow", "keyboardWillHide"] as const)
    : (["keyboardDidShow", "keyboardDidHide"] as const);

/** Whether the phone's keyboard is up, and the room it takes that no other part of the app gives. */
export function useKeyboard() {
  const [height, setHeight] = useState(() => Keyboard.metrics()?.height ?? 0);
  useEffect(() => {
    const listeners = [
      Keyboard.addListener(SHOWS, ({ endCoordinates }) => setHeight(endCoordinates.height)),
      Keyboard.addListener(HIDES, () => setHeight(0)),
    ];
    return () => {
      for (const listener of listeners) listener.remove();
    };
  }, []);
  // On Android the app's frame makes the room (app.tsx).
  return { up: height > 0, room: Platform.OS === "ios" ? height : 0 };
}
