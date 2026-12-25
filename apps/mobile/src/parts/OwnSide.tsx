import type { ReactNode } from "react";
import { View } from "react-native";
import { directionOf } from "../languages.ts";
import { useDirection } from "../theme/look.tsx";

interface OwnSideProps {
  /** The words whose language says the side. */
  readonly of: string;
  readonly children: ReactNode;
}

/** Words of a CV, a form or the agent start at their own language's side, whichever the app is in. */
export function OwnSide({ of, children }: OwnSideProps) {
  return <View style={{ direction: directionOf(of, useDirection()) }}>{children}</View>;
}
