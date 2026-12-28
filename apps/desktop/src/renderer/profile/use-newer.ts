import { useState } from "react";
import type { MarkedProfile } from "../../shared/profile.ts";
import type { Found } from "./use-row-form.tsx";

/**
 * What a refused save of a form found, and the newer version the person takes. `taken` counts those they
 * took: it is the form's key, so that its fields start anew with each.
 */
export function useNewer(take: (profile: MarkedProfile) => void) {
  const [there, setThere] = useState<Found & { readonly profile: MarkedProfile }>();
  const [taken, setTaken] = useState(0);
  const refused = async () => {
    const profile = await window.applycalm.getProfile();
    setThere((before) => ({ profile, save: (before?.save ?? 0) + 1 }));
  };
  const onTake = () => {
    if (there === undefined) return;
    take(there.profile);
    setTaken((before) => before + 1);
    setThere(undefined);
  };
  return { there, taken, refused, onTake };
}
