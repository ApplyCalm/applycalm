import { useEffect, useState } from "react";
import type { FrameData } from "./frame-data.ts";
import { personOf } from "./person.ts";

/**
 * The person's name from My profile, read again at each new address, so a saved name shows at
 * once. A failed read rises to the developer console; My profile itself says it could not read it.
 */
export function usePerson(): FrameData["person"] {
  const [person, setPerson] = useState<FrameData["person"]>(undefined);
  useEffect(() => {
    let current = true;
    async function load(): Promise<void> {
      const profile = await window.applycalm.getProfile();
      if (current) setPerson(personOf(profile.contact?.name));
    }
    const reload = () => void load();
    reload();
    addEventListener("hashchange", reload);
    return () => {
      current = false;
      removeEventListener("hashchange", reload);
    };
  }, []);
  return person;
}
