// How the design review reads a computed colour: how see-through it is, and how far apart two
// colours look.

function channels(colour: string): number[] | undefined {
  const match = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/.exec(colour);
  return match === null ? undefined : match.slice(1).map((part) => Number(part ?? 1));
}

export const opaque = (colour: string) => channels(colour)?.[3] === 1;
export const clear = (colour: string) => channels(colour)?.[3] === 0;

function lab(colour: string): number[] {
  const [r = 0, g = 0, b = 0] = (channels(colour) ?? []).slice(0, 3).map((value) => {
    const share = value / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  const xyz = [
    (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047,
    0.2126 * r + 0.7152 * g + 0.0722 * b,
    (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883,
  ].map((t) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116));
  const [x = 0, y = 0, z = 0] = xyz;
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** How far apart two opaque colours look, as CIE76's distance in Lab. */
export function difference(first: string, second: string): number {
  const a = lab(first);
  const b = lab(second);
  return Math.hypot(...a.map((value, at) => value - (b[at] ?? 0)));
}
