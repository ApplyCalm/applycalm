import { useCallback, useEffect, useRef, useState } from "react";
import type { MentionAsk, ShownFacts } from "../../shared/mentions.ts";

/**
 * What the agent would be given of a mention, read from the store as the agent's turn reads it
 * (main/mention-view.ts): with its chip, as its application changes, and whenever `read` is called.
 */
export function useMentionFacts({ application, mention }: MentionAsk) {
  const [facts, setFacts] = useState<ShownFacts | "failed">();
  // The read under way, whose answer alone counts. None does once the chip is gone.
  const latest = useRef<object>(undefined);
  const read = useCallback(async () => {
    const own = {};
    latest.current = own;
    const keep = (found: ShownFacts | "failed") => {
      if (latest.current === own) setFacts(found);
    };
    try {
      keep(await window.applycalm.mentionFacts({ application, mention }));
    } catch (error) {
      keep("failed");
      throw error;
    }
  }, [application, mention]);
  useEffect(() => {
    void read();
    const stop = window.applycalm.onJobChanged((changed) => {
      if (mention.kind === "application" && changed === String(mention.id)) void read();
    });
    return () => {
      latest.current = undefined;
      stop();
    };
  }, [read, mention]);
  return { facts, read };
}
