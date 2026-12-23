// Reads one PDF of a draft that may be locked, then the page ends it (locked-pdf.ts). PDF.js can
// work without end on a damaged file, which here never holds the page's own thread.
import { isLocked, unlockedText } from "@applycalm/resume-engine/pdf-lock";
import { isPdfAsk } from "./pdf-lock-ask.ts";

self.addEventListener("message", ({ data }: MessageEvent<unknown>) => {
  if (!isPdfAsk(data)) return;
  const answer =
    "password" in data
      ? unlockedText(data.bytes, data.password, data.most)
      : isLocked(data.bytes).then((locked) => ({ locked }));
  // An error told here reaches the page as the worker's own.
  answer.then((given) => self.postMessage(given, [])).catch(reportError);
});
