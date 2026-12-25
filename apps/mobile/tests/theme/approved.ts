// The desktop's new colours that the owner approved on 2026-12-25, by their names in its style
// sheet. The phone has them first. Once packages/ui/src/styles.css has a name too,
// tokens.test.ts holds this list to it, so the two cannot part.
export const APPROVED = {
  light: {
    link: "#1a60db",
    action: "#1d61e8",
    "on-action": "#ffffff",
    stop: "#cd2644",
    "hue-indigo": "#6545ce",
    "hue-green": "#4a9413",
    "hue-pink": "#b13da3",
    "hue-sky": "#028bc8",
    "hue-teal": "#019293",
    "hue-coral": "#c71e4a",
  },
  dark: {
    link: "#6ea9ff",
    action: "#1d61e8",
    "on-action": "#ffffff",
    stop: "#cd2644",
  },
} as const;
