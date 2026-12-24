import Svg, { Path } from "react-native-svg";
import { useColours } from "../theme/look.tsx";

const SIDE = 40;
/** The shapes of assets/brand/applycalm-mark-mono.svg. */
const SHAPES = [
  "M 47.5 36 57 15 H 63.2 Q 64.6 15 65.3 16.6 L 90.1 81.8 Q 91 84 88.6 84 H 70.7 Q 69.1 84 68.4 82.5 Z",
  "M 59.5 68.5 H 68.8 L 65.6 76.4 Z",
  "M 38.5 55.5 H 59.5 L 68.8 68.5 H 30.5 Z",
  "M 6.8 81.8 34.7 19.1 C 37.7 12.4 43.7 8.5 50.6 8.5 C 56.9 8.5 62.2 11.4 65.1 16.2 C 61.8 17.4 59.8 19.8 58.1 23.4 L 31 82.5 Q 30.3 84 28.6 84 H 8.4 Q 5.8 84 6.8 81.8 Z",
] as const;

/** ApplyCalm's own mark. The name stands in words beside it. */
export function Mark() {
  const { ink } = useColours();
  return (
    <Svg width={SIDE} height={SIDE} viewBox="0 0 96 96" accessibilityElementsHidden>
      {SHAPES.map((shape) => (
        <Path key={shape} d={shape} fill={ink} />
      ))}
    </Svg>
  );
}
