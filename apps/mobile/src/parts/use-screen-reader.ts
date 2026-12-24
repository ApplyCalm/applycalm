import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/** Whether VoiceOver or TalkBack reads the screen to the person now. */
export function useScreenReader(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const listener = AccessibilityInfo.addEventListener("screenReaderChanged", setOn);
    void AccessibilityInfo.isScreenReaderEnabled().then(setOn);
    return () => listener.remove();
  }, []);
  return on;
}
