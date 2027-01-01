// What the person typed as the other computer heard it, for the tests of their typing.
import type { Guest } from "../test-computer.ts";

/** What went into the page, in its order. */
export const typed = ({ heard }: Guest) =>
  heard.flatMap((one) => {
    if (one.type === "text") return [one.text];
    if (one.type === "key") return [`<${one.key}>`];
    return one.type === "tap" ? ["<tap>"] : [];
  });

export const takes = (guest: Guest, takesText: boolean) =>
  guest.end.send({ type: "field", tab: 5, takesText });
