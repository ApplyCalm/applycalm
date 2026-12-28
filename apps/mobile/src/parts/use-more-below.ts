import { useState } from "react";
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from "react-native";

/** Whether a part that scrolls has more under its lower edge, with what it has to listen to. */
export function useMoreBelow() {
  const [room, setRoom] = useState(0);
  const [height, setHeight] = useState(0);
  const [offset, setOffset] = useState(0);
  return {
    more: height - room - offset > 1,
    onLayout: ({ nativeEvent }: LayoutChangeEvent) => setRoom(nativeEvent.layout.height),
    onContentSizeChange: (_width: number, content: number) => setHeight(content),
    onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) =>
      setOffset(nativeEvent.contentOffset.y),
  };
}
