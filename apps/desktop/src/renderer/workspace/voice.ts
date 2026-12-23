// Writes to a polite live region at the pace a screen reader can follow, as T3 Code's announcer
// does (useLiveRegion.ts, ThreadActivityAnnouncer.tsx).

/** Long enough for a screen reader to notice one text before the next replaces it. */
const GAP_MS = 2000;
/** A step waits while the words before it are read, by their length. */
const HOLD_MS_A_CHARACTER = 50;
const HOLD_MAX_MS = 15_000;
/** The words leave the page once read, so a reader that walks the page does not meet them again. */
const CLEAR_MS = 20_000;
const SPACE = String.fromCharCode(160);
/** The longest text the step after it waits out, so none is cut off by the next. */
const LONGEST = HOLD_MAX_MS / HOLD_MS_A_CHARACTER;
const letters = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** The start of a `text` too long to hear at once, up to a whole word where it has spaces. */
export function shortened(text: string): string | undefined {
  const whole = text.trim();
  if (whole.length <= LONGEST) return undefined;
  let kept = "";
  for (const { segment } of letters.segment(whole)) {
    if (kept.length + segment.length > LONGEST) break;
    kept += segment;
  }
  return kept.replace(/\s\S*$/u, "").trimEnd();
}

/** One text of several, each ending as a sentence, so a reader pauses between them. */
export const joined = (texts: readonly string[]): string =>
  texts.map((text) => (/[.!?:…؟]$/u.test(text) ? text : `${text}.`)).join(" ");

export interface Voice {
  /** Says `text` as soon as the text before it was noticed. None is lost. */
  readonly say: (text: string) => void;
  /** Says `text` as `say` does, after the step that waits, which it does not make old. */
  readonly also: (text: string) => void;
  /** Says a step once it is quiet. A newer step takes its place while it waits. */
  readonly step: (text: string) => void;
  readonly stop: () => void;
}

export function voiceOn(write: (text: string) => void): Voice {
  let waiting: string[] = [];
  let next: string | undefined;
  let written = "";
  let noticedAt = 0;
  let quietAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let clearing: ReturnType<typeof setTimeout> | undefined;

  function put(text: string): void {
    // A region that is given the text it holds says nothing, so a repeat ends in one more space.
    written = text === written ? text + SPACE : text;
    write(written);
    noticedAt = Date.now() + GAP_MS;
    const hold = Math.max(GAP_MS, text.length * HOLD_MS_A_CHARACTER);
    quietAt = Date.now() + Math.min(HOLD_MAX_MS, hold);
    clearTimeout(clearing);
    clearing = setTimeout(() => {
      written = "";
      write("");
    }, CLEAR_MS);
  }

  function go(): void {
    clearTimeout(timer);
    const has = waiting.length > 0;
    if (!has && next === undefined) return;
    const wait = (has ? noticedAt : quietAt) - Date.now();
    if (wait > 0) {
      timer = setTimeout(go, wait);
      return;
    }
    const text = has ? waiting.join(" ") : (next ?? "");
    if (has) waiting = [];
    else next = undefined;
    put(text);
    go();
  }

  return {
    say: (text) => {
      waiting.push(text);
      // The step that waited is older than these words.
      next = undefined;
      go();
    },
    also: (text) => {
      waiting.push(joined(next === undefined ? [text] : [next, text]));
      next = undefined;
      go();
    },
    step: (text) => {
      next = text;
      go();
    },
    stop: () => {
      clearTimeout(timer);
      clearTimeout(clearing);
    },
  };
}
