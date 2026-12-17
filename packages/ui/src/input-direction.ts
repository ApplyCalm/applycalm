// Chromium falls back to LTR for dir="auto" until it finds a strong character.
// Keep the page direction while the person types a number or punctuation.
export function inputDirection(value: string): "auto" | undefined {
  return /[\p{Letter}\u061c\u200e\u200f]/u.test(value) ? "auto" : undefined;
}
