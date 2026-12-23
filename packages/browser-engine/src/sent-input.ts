// Whether an input a page hears is one Playwright sends it now. The person's own press can come
// while the agent's is under way, and the app takes the person's while they point at a field. A
// change here is the owner's to read line by line (AGENTS.md, rule 28).
import { Option, Schema } from "effect";

/** A command of Playwright's that sends a page an input. */
export interface SentInput {
  readonly method: string;
  readonly params: unknown;
}

/** An input as the page's `before-mouse-event` or `before-input-event` tells it. */
export type HeardInput =
  /** `at` is in the page's own pixels. */
  | { readonly type: string; readonly at: { readonly x: number; readonly y: number } }
  | { readonly type: string; readonly key: string; readonly code: string };

const readMouse = Schema.decodeUnknownOption(
  Schema.Struct({ type: Schema.String, x: Schema.Number, y: Schema.Number }),
);
const readKey = Schema.decodeUnknownOption(
  Schema.Struct({
    type: Schema.String,
    key: Schema.optionalKey(Schema.String),
    code: Schema.optionalKey(Schema.String),
  }),
);

// A page hears an enter or a leave with the move that makes it.
const MOUSE: ReadonlyMap<string, readonly string[]> = new Map([
  ["mousePressed", ["mouseDown"]],
  ["mouseReleased", ["mouseUp"]],
  ["mouseMoved", ["mouseMove", "mouseEnter", "mouseLeave"]],
]);
/** How far apart two places are one, as Chromium rounds a place to whole pixels. */
const NEAR = 2;

const goesDown = (type: string): boolean => type.toLowerCase().endsWith("keydown");

/** Whether `heard` is the input `sent` sends. One that cannot be told apart counts as sent. */
export function isSentAs({ method, params }: SentInput, heard: HeardInput): boolean {
  if ("at" in heard) {
    if (method.endsWith("KeyEvent") || method === "Input.insertText") return false;
    const mouse = method === "Input.dispatchMouseEvent" ? readMouse(params) : Option.none();
    if (Option.isNone(mouse)) return true;
    const { type, x, y } = mouse.value;
    const { at } = heard;
    const near = Math.abs(at.x - x) <= NEAR && Math.abs(at.y - y) <= NEAR;
    return near && MOUSE.get(type)?.includes(heard.type) === true;
  }
  if (method === "Input.dispatchMouseEvent" || method === "Input.insertText") return false;
  const key = method === "Input.dispatchKeyEvent" ? readKey(params) : Option.none();
  if (Option.isNone(key)) return true;
  const { type, key: name, code } = key.value;
  // "char" writes the letter of a press, and no page hears it as a key of its own.
  if (type === "char" || goesDown(type) !== goesDown(heard.type)) return false;
  return code === undefined || code === "" ? name === heard.key : code === heard.code;
}
