import Check from "lucide-react-native/icons/check";
import { useWindowDimensions, View } from "react-native";
import { useColours, useStepDone } from "../theme/look.tsx";
import { EDGE, MOST, SIDE, SPACE } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import { Words } from "./Words.tsx";

type State = "done" | "now" | "later";
interface StepsProps {
  /** Where the person is, in one sentence for a screen reader. */
  readonly label: string;
  readonly steps: readonly { readonly name: string; readonly state: State }[];
}

/** From this text size on, four names no longer fit beside each other on a small phone. */
const LARGE_TEXT = 1.4;

function Circle({ number, state }: { readonly number: number; readonly state: State }) {
  const colours = useColours();
  const side = SIDE.step * Math.max(1, Math.min(useWindowDimensions().fontScale, MOST.mark));
  const ground = { done: useStepDone(), now: colours.action, later: colours.lit };
  return (
    <View
      style={{
        width: side,
        height: side,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: side,
        backgroundColor: ground[state],
      }}
    >
      {state === "done" ? (
        <Icon icon={Check} tone="onAction" />
      ) : (
        <Words
          size="meta"
          weight="strong"
          tone={state === "now" ? "onAction" : "inkMuted"}
          maxFontSizeMultiplier={MOST.mark}
        >
          {number}
        </Words>
      )}
    </View>
  );
}

function Name({ name, state }: { readonly name: string; readonly state: State }) {
  return (
    <Words
      size="small"
      weight={state === "now" ? "strong" : "regular"}
      tone={state === "now" ? "ink" : "inkMuted"}
      centred
    >
      {name}
    </Words>
  );
}

/** The steps of the way to an application that was sent, with the one the person is at. */
export function Steps({ label, steps }: StepsProps) {
  const colours = useColours();
  const past = useStepDone();
  const across = useWindowDimensions().fontScale < LARGE_TEXT;
  const line = (shown: boolean, done: boolean) => (
    <View
      style={{
        flex: 1,
        height: EDGE,
        backgroundColor: !shown ? undefined : done ? past : colours.line,
      }}
    />
  );
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={{ flexDirection: across ? "row" : "column", gap: across ? 0 : SPACE.s }}
    >
      {steps.map(({ name, state }, at) =>
        across ? (
          <View key={name} style={{ flex: 1, gap: SPACE.xs }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE.xs }}>
              {line(at > 0, state !== "later")}
              <Circle number={at + 1} state={state} />
              {line(at < steps.length - 1, state === "done")}
            </View>
            <Name {...{ name, state }} />
          </View>
        ) : (
          <View key={name} style={{ flexDirection: "row", alignItems: "center", gap: SPACE.m }}>
            <Circle number={at + 1} state={state} />
            <Name {...{ name, state }} />
          </View>
        ),
      )}
    </View>
  );
}
