// How the design review reads a computed colour: how see-through it is, and how far apart two
// colours look.

const RGB = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/;
/** What the browser computes for a mixed colour, as the see-through fills of the app's classes. */
const OKLAB = /^oklab\(([-\d.e]+) ([-\d.e]+) ([-\d.e]+)(?: \/ ([\d.e-]+))?\)$/;

/** Red, green and blue up to 255, and how opaque the colour is, or undefined for one it cannot read. */
function channels(colour: string): number[] | undefined {
  const plain = RGB.exec(colour);
  if (plain !== null) return plain.slice(1).map((part) => Number(part ?? 1));
  const mixed = OKLAB.exec(colour);
  if (mixed === null) return undefined;
  const [light = 0, a = 0, b = 0, alpha = 1] = mixed.slice(1).map((part) => Number(part ?? 1));
  return [...fromOklab(light, a, b), alpha];
}

/** The numbers are those of CSS Color 4 for Oklab and sRGB. */
function fromOklab(light: number, a: number, b: number): number[] {
  const long = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const middle = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const short = (light - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * long - 3.3077115913 * middle + 0.2309699292 * short,
    -1.2684380046 * long + 2.6097574011 * middle - 0.3413193965 * short,
    -0.0041960863 * long - 0.7034186147 * middle + 1.707614701 * short,
  ].map((share) => {
    const lit = share <= 0.0031308 ? 12.92 * share : 1.055 * share ** (1 / 2.4) - 0.055;
    return 255 * Math.min(1, Math.max(0, lit));
  });
}

export const opaque = (colour: string) => channels(colour)?.[3] === 1;
export const clear = (colour: string) => channels(colour)?.[3] === 0;

/** How `colour` looks drawn on the opaque `ground`, as an rgb(). One it cannot read stays as it is. */
export function over(colour: string, ground: string): string {
  const [top, under] = [channels(colour), channels(ground)];
  const alpha = top?.[3] ?? 1;
  if (top === undefined || under === undefined || (alpha === 1 && RGB.test(colour))) return colour;
  const mixed = [0, 1, 2].map((at) => (top[at] ?? 0) * alpha + (under[at] ?? 0) * (1 - alpha));
  return `rgb(${mixed.map((value) => value.toFixed(2)).join(", ")})`;
}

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
