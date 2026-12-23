import { useEffect, useState } from "react";
import { type Given, type Shows, shownFor, showsOf } from "./feed-picture.ts";
import { useRunActions } from "./run-actions.ts";

/** What the tile of picture `id` draws once the main process answered for it. */
export function useFeedPicture(id: number): Shows | undefined {
  const ask = useRunActions()?.picture;
  const [given, setGiven] = useState<Given>();
  useEffect(() => {
    if (ask === undefined) return undefined;
    let shown = true;
    const read = async () => {
      try {
        const address = await ask(id);
        if (shown) setGiven({ id, shows: showsOf(address) });
      } catch (error) {
        // The tile says the picture was not read, and the failure still rises (rule 14).
        if (shown) setGiven({ id, shows: "unread" });
        throw error;
      }
    };
    void read();
    return () => {
      shown = false;
    };
  }, [ask, id]);
  return shownFor(given, id);
}
