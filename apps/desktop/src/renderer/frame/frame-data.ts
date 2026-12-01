import { createContext, useContext } from "react";
import type { Application } from "../preview/model.ts";

/** What the frame shows of the person's own data: their applications in progress and name. */
export interface FrameData {
  readonly workingOn: readonly Application[];
  /** Undefined until the person has a profile. */
  readonly person: { readonly first: string; readonly initial: string } | undefined;
}

/** The frame of a first run: nothing in progress and no profile yet. */
export const FIRST_RUN: FrameData = { workingOn: [], person: undefined };

export const FrameDataContext = createContext<FrameData>(FIRST_RUN);

export function useFrameData(): FrameData {
  return useContext(FrameDataContext);
}
