import { createContext } from "react";

export const FindRequest = createContext<ReturnType<typeof findRequests> | undefined>(undefined);

// A sidebar command can arrive before the chosen application has loaded its feed.
export function findRequests() {
  let pending: { id: string; hash: string } | undefined;
  let feed: { id: string; open: () => void } | undefined;
  const deliver = () => {
    if (!pending || pending.hash !== location.hash || feed?.id !== pending.id) return;
    pending = undefined;
    feed.open();
  };
  return {
    ask(id: string, hash: string) {
      pending = { id, hash };
      location.hash = hash;
      deliver();
    },
    moved() {
      if (pending?.hash !== location.hash) pending = undefined;
    },
    listen(id: string, open: () => void) {
      feed = { id, open };
      deliver();
      return () => {
        feed = undefined;
      };
    },
  };
}
