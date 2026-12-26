import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/** Whether the person asked the phone for less motion, as Remove animations on Android does. */
export function useLessMotion(): boolean {
  const [less, setLess] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setLess);
    const changes = AccessibilityInfo.addEventListener("reduceMotionChanged", setLess);
    return () => changes.remove();
  }, []);
  return less;
}
