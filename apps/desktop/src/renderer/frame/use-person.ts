import { useEffect, useState } from "react";
import type { FrameData } from "./frame-data.ts";
import { latestReads } from "../latest.ts";
import { personOf } from "./person.ts";

/**
 * The person's name from My profile, read again at each new address, so a saved name shows at
 * once, and as the person comes back to the window, as they may have changed it on their phone. A
 * failed read rises to the developer console; My profile itself says it could not read it.
 */
export function usePerson(): FrameData["person"] {
  const [person, setPerson] = useState<FrameData["person"]>(undefined);
  useEffect(() => {
    const reads = latestReads(setPerson);
    const reload = () =>
      void reads.read(async () => {
        const profile = await window.applycalm.getProfile();
        return personOf(profile.contact?.name);
      });
    reload();
    addEventListener("hashchange", reload);
    addEventListener("focus", reload);
    return () => {
      reads.stop();
      removeEventListener("hashchange", reload);
      removeEventListener("focus", reload);
    };
  }, []);
  return person;
}
