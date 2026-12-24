// Which frame began the last load of each frame of a page. A form may load another frame than its
// own, or the whole tab, and the request then names only the frame it loads.

/** The loads in one page, by the ids of the frames. */
export function frameLoads() {
  const begun = new Map<number, number | undefined>();
  return {
    /** The frame `by` began to load `frame`. */
    starts: (frame: number, by: number | undefined): void => void begun.set(frame, by),
    begunBy: (frame: number): number | undefined => begun.get(frame),
    /** The page left for another document. Its frames went with it, and its own load has left. */
    left: (): void => begun.clear(),
  };
}
