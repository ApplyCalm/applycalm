import { useCallback } from "react";
import { useFrameData } from "../frame/frame-data.ts";

/** The job search an address names, or null once the person has removed it. */
export function useKnownSearch(): (search: string | null) => string | null {
  const { searches } = useFrameData();
  return useCallback(
    (search) =>
      searches === undefined || searches.some(({ id }) => id === search) ? search : null,
    [searches],
  );
}
