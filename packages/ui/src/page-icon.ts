/**
 * The look of an icon that stands for a page, a section of Settings, a route or a file: a hue of its
 * own with a light fill. The same thing has the same hue on every screen. The classes are written
 * out, so Tailwind finds them. An icon of a status is never drawn this way (DESIGN.md, Colours).
 */
export const PAGE_ICON = {
  copper: "page-icon text-hue-copper",
  indigo: "page-icon text-hue-indigo",
  green: "page-icon text-hue-green",
  pink: "page-icon text-hue-pink",
  sky: "page-icon text-hue-sky",
  teal: "page-icon text-hue-teal",
  coral: "page-icon text-hue-coral",
} as const;

export type Hue = keyof typeof PAGE_ICON;
