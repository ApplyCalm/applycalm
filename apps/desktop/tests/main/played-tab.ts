// A tab of a list whose moves and presses the test plays, for the tests of the person's hold on it.
import type { Move } from "../../src/main/find-hold.ts";

export const move = (url: string, more: Partial<Move> = {}): Move => ({
  url,
  sameDocument: false,
  byPage: true,
  ...more,
});

/** A tab whose moves and presses the test plays. */
export function played() {
  const at = { gone: false };
  const [moves, heardPress] = [new Set<(move: Move) => void>(), new Set<() => void>()];
  const closed = new Set<() => void>();
  return {
    at,
    tells: {
      moves: (heard: (move: Move) => void) => {
        moves.add(heard);
        return () => moves.delete(heard);
      },
      presses: (heard: () => void) => {
        heardPress.add(heard);
        return () => heardPress.delete(heard);
      },
      closes: (heard: () => void) => {
        closed.add(heard);
        return () => closed.delete(heard);
      },
      gone: () => at.gone,
    },
    closes: () => {
      at.gone = true;
      closed.forEach((heard) => heard());
    },
    goes: (to: Move) => moves.forEach((heard) => heard(to)),
    presses: () => heardPress.forEach((heard) => heard()),
    heard: () => moves.size + heardPress.size + closed.size,
  };
}
