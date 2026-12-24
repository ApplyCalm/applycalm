import { use, useEffect, useRef } from "react";
import { Keyboard } from "react-native";
import { LiftOver, type Shown } from "./Page.tsx";

/** While the person types, the page keeps the part with the field over the keyboard. */
export function useOverKeyboard() {
  const part = useRef<Shown>(null);
  const typing = useRef(false);
  const lift = use(LiftOver);
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", ({ endCoordinates }) => {
      if (typing.current && part.current !== null) lift(part.current, endCoordinates.screenY);
    });
    return () => shown.remove();
  }, [lift]);
  const onFocus = () => {
    typing.current = true;
    // Coming from another field, the keyboard is up already and tells nobody.
    const up = Keyboard.metrics();
    if (up && part.current !== null) lift(part.current, up.screenY);
  };
  const onBlur = () => {
    typing.current = false;
  };
  return { part, onFocus, onBlur };
}
