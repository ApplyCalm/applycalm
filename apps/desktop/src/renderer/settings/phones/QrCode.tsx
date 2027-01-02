import { useLayoutEffect, useRef } from "react";
import { qrSquares } from "./qr-squares.ts";

/** The canvas pixels along one square, so its edges stay sharp on a dense screen. */
const PIXELS = 8;

/** Draws `text` as a QR code in the canvas's own two colours. */
function draw(canvas: HTMLCanvasElement, text: string): void {
  const squares = qrSquares(text);
  canvas.width = squares.length * PIXELS;
  canvas.height = canvas.width;
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("The canvas gave nothing to draw the code with.");
  const { backgroundColor, color } = getComputedStyle(canvas);
  context.fillStyle = backgroundColor;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = color;
  for (const [y, row] of squares.entries())
    for (const [x, dark] of row.entries())
      if (dark) context.fillRect(x * PIXELS, y * PIXELS, PIXELS, PIXELS);
}

interface QrCodeProps {
  readonly text: string;
  /** What a screen reader says in place of the picture. */
  readonly name: string;
  /** For a short text, whose squares are large enough at this size. */
  readonly small?: boolean;
}

/**
 * `text` as a QR code. Its ground stays light in dark mode and in a contrast theme of the system,
 * as many cameras read no other.
 */
export function QrCode({ text, name, small = false }: QrCodeProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (canvas.current !== null) draw(canvas.current, text);
  }, [text]);
  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={name}
      data-part="phone-qr"
      data-paper=""
      className={`${small ? "size-40" : "size-60"} shrink-0 self-center rounded-control border border-line bg-raised text-ink forced-color-adjust-none`}
    />
  );
}
