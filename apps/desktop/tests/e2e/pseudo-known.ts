// Where the app has no room for longer words yet, as docs/log/next.md lists. pseudo.e2e.ts fails on
// a break that is not here, and on a line here that no longer breaks. The list only gets shorter.
interface Known {
  readonly place: string;
  /** The preview pages the place is on. */
  readonly screens: RegExp;
  readonly breaks: readonly RegExp[];
}

export const KNOWN: readonly Known[] = [
  {
    place: "the sidebar's rows, where a long next step leaves the company no room",
    screens: /./,
    breaks: [
      /^Cut at its start: span "(?:Fernbrook Analytics|Saffron Pay|Quillmark|Brightwater Energy|Kestrel Maps)"$/,
      /^Cut off: ul "(?:Frontend Engineer, Maps|New application and a few more~)-?\d+m/,
    ],
  },
  {
    place: "the sidebar's destinations, whose words wrap in a row of one line",
    screens: /./,
    breaks: [/^Cut below: a "Saved answers and a few mor~"$/],
  },
  {
    place: "the whole frame, which grows past the window beside a long toolbar",
    screens: /^(?:error\/)?workspace\//,
    breaks: [/^Cut (?:off|below): div "ApplyCalmApplications and a few mo~Works/],
  },
  {
    place: "the browser's address, beside the driving mark and Take control",
    screens: /^(?:error\/)?workspace\//,
    breaks: [/^Cut at its start: span "[\w.]+\.(?:com|io|jo)\/[^"]*"$/],
  },
  {
    place: "the feed's lines, where a long label leaves a site or a file no room",
    screens: /^(?:error\/)?workspace\//,
    breaks: [
      /^Cut at its start: bdi "(?:[\w.]+\.(?:com|io|jo)(?:\/[^"]*)?|First name, Last name, Email[^"]*|[\w-]+\.pdf)"$/,
      /^Cut off: section "feed"$/,
    ],
  },
  {
    place: "a finished run's fold in the feed, whose words wrap",
    screens: /^workspace\//,
    breaks: [/^Cut below: button "[\d:]+ [AP]MYou stopped after/],
  },
  {
    place: "the buttons at the foot of the certification form",
    screens: /^profile\//,
    breaks: [/^Cut below: button "(?:Save|Remove) certification and a few more wor/],
  },
  {
    place: "Settings' rows, where a wide control leaves the words no room",
    screens: /^(?:(?:first|error)\/)?settings/,
    breaks: [
      /^Runs out: (?:h3 "Appearance and a few~"|div "How ApplyCalm's screens look)/,
      /^Runs out: p "(?:Not signed in|Finish signing in|Signed in with|Could not open the sign-in page)/,
    ],
  },
  {
    place: "the Status heading of Codex's account, beside its sign-in controls",
    screens: /^settings\/codex\//,
    breaks: [/^Runs out: h4 "Status and a~"$/],
  },
];

export const knownBreak = (screen: string, fault: string): Known | undefined =>
  KNOWN.find(
    ({ screens, breaks }) => screens.test(screen) && breaks.some((pattern) => pattern.test(fault)),
  );
