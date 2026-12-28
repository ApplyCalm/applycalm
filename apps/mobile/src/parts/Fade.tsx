import { View } from "react-native";
import { useColours } from "../theme/look.tsx";

interface FadeProps {
  readonly height: number;
  /** The ground it runs out into. */
  readonly on?: "sunken" | "raised";
}

/** Lets a page run out into its own ground at the lower edge of its place, the half of it at the
 * edge full, so that no piece of a word shows there. */
export function Fade({ height, on = "sunken" }: FadeProps) {
  const ground = useColours()[on];
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        bottom: 0,
        start: 0,
        end: 0,
        height,
        // The ground's own colour made clear, as a plain `transparent` is a clear black.
        experimental_backgroundImage: `linear-gradient(${ground}00, ${ground} 50%)`,
      }}
    />
  );
}
