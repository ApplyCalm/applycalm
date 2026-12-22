// Where the app has no room for longer words yet, as docs/log/next.md lists. pseudo.e2e.ts fails on
// a break that is not here, and on a line here that no longer breaks. The list only gets shorter.
interface Known {
  readonly place: string;
  readonly breaks: readonly RegExp[];
}

export const KNOWN: readonly Known[] = [
  {
    place: "the sidebar's rows, where a long next step leaves the company no room",
    breaks: [
      /^Cut at its start: span "(?:Fernbrook Analytics|Saffron Pay|Quillmark|Brightwater Energy|Kestrel Maps)"$/,
      /^Cut off: ul "(?:Frontend Engineer, Maps|New application and a few more~)-?\d+m/,
    ],
  },
  {
    place: "the sidebar's destinations, whose words wrap in a row of one line",
    breaks: [/^Cut below: a "Saved answers and a few mor~"$/],
  },
  {
    place: "the whole frame, which grows past the window beside a long toolbar",
    breaks: [/^Cut (?:off|below): div "ApplyCalmApplications and a few mo~Works/],
  },
  {
    place: "the browser's address, beside the driving mark and Take control",
    breaks: [/^Cut at its start: span "[\w.]+\.(?:com|io|jo)\/[^"]*"$/],
  },
  {
    place: "the feed's lines, where a long label leaves a site or a file no room",
    breaks: [
      /^Cut at its start: bdi "(?:[\w.]+\.(?:com|io|jo)(?:\/[^"]*)?|First name, Last name, Email[^"]*|[\w-]+\.pdf)"$/,
      /^Cut off: section "feed"$/,
    ],
  },
  {
    place: "a finished run's fold in the feed, whose words wrap",
    breaks: [/^Cut below: button "[\d:]+ [AP]MYou stopped after/],
  },
  {
    place: "the buttons at the foot of the certification form",
    breaks: [/^Cut below: button "(?:Save|Remove) certification and a few more wor/],
  },
  {
    place: "Settings' rows, where a wide control leaves the words no room",
    breaks: [
      /^Runs out: (?:h3 "Appearance and a few~"|div "How ApplyCalm's screens look)/,
      /^Runs out: p "(?:Not signed in|Finish signing in|Signed in with|Could not open the sign-in page)/,
    ],
  },
  {
    place: "an application's facts, whose heading runs over the next column",
    breaks: [/^Runs out: h4 "Status and a~"$/],
  },
];

export const knownBreak = (fault: string): Known | undefined =>
  KNOWN.find(({ breaks }) => breaks.some((pattern) => pattern.test(fault)));
