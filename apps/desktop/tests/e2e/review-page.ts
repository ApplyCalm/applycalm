// The page the owner reviews pictures on (PROGRESS, Next 102): every picture of a measured pass
// that is not the approved one, by screen, beside its approved picture where there is one. It is
// plain HTML with no script, so it opens from the disk as it is.

/** A picture the measured pass took. */
export interface Taken {
  /** Its name in the shots folder, such as `workspace/kestrel-en-light-usual`. */
  readonly name: string;
  /** How it differs from the approved picture, or undefined when it is that picture. */
  readonly fault: string | undefined;
  /** Whether `docs/design/approved/` holds a picture of this name. */
  readonly approved: boolean;
}

export interface Review {
  readonly taken: readonly Taken[];
  /** How many pictures a whole pass takes. */
  readonly expected: number;
  /** The folder of the approved pictures, as a link from the page. */
  readonly approvedFolder: string;
}

const LANGUAGES = { en: "English", ar: "Arabic" } as const;
const APPEARANCES = ["light", "dark"] as const;
const SIZES = { usual: [1280, 800], smallest: [960, 640] } as const;
const NAME = /^(.+)-(en|ar)-(light|dark)-(usual|smallest)$/;

const STYLE = `
:root { color-scheme: light dark; --ground: #f6f5f1; --ink: #1d1c1a; --muted: #6b6963; --line: #d9d6ce; }
@media (prefers-color-scheme: dark) {
  :root { --ground: #161513; --ink: #ecebe7; --muted: #a09d96; --line: #34322e; }
}
body { margin: 0; padding: 24px; background: var(--ground); color: var(--ink); font: 14px/1.5 system-ui, sans-serif; }
h1 { margin: 0 0 4px; font-size: 20px; font-weight: 600; }
h2 { margin: 32px 0 12px; padding-top: 12px; border-top: 1px solid var(--line); font-size: 16px; font-weight: 600; }
p { margin: 0 0 4px; }
a { color: inherit; }
nav ul { margin: 16px 0 0; padding: 0; columns: 240px; list-style: none; }
nav span, figcaption, .panels span { color: var(--muted); }
figure { margin: 0 0 24px; }
figcaption { margin-bottom: 8px; }
figcaption strong { color: var(--ink); font-weight: 600; }
.panels { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.panels span { display: block; margin-bottom: 4px; font-size: 12px; }
.alone > div { grid-column: span 2; }
img { display: block; width: 100%; height: auto; }
.panels a, .changed { display: block; border: 1px solid var(--line); }
.changed div { position: relative; isolation: isolate; overflow: hidden; filter: brightness(4); }
.changed img + img { position: absolute; inset: 0; mix-blend-mode: difference; }
`;

/** Text made safe to stand in the page, in an element or in an attribute. */
const safe = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/**
 * A link to a file beside the page. Each part of its path is encoded, so a name with a colon, a
 * hash or a question mark still names that file and nothing else.
 */
const linkTo = (...parts: readonly string[]): string =>
  parts
    .flatMap((part) => part.split("/"))
    .filter((part) => part !== "")
    .map(encodeURIComponent)
    .join("/");

interface Parts {
  readonly screen: string;
  readonly language: keyof typeof LANGUAGES;
  readonly appearance: (typeof APPEARANCES)[number];
  readonly size: keyof typeof SIZES;
}

interface Waiting extends Parts {
  readonly name: string;
  readonly fault: string;
  readonly approved: boolean;
}

/** The parts of a picture's name. */
function partsOf(name: string): Parts {
  const [, screen, language, appearance, size] = NAME.exec(name) ?? [];
  if (
    screen === undefined ||
    (language !== "en" && language !== "ar") ||
    (appearance !== "light" && appearance !== "dark") ||
    (size !== "usual" && size !== "smallest")
  )
    throw new Error(`${name} is not the name of a picture of the measured pass`);
  return { screen, language, appearance, size };
}

/** A picture that waits, with the parts of its name. */
const waitingOf = ({ name, fault, approved }: Taken): Waiting[] =>
  fault === undefined ? [] : [{ name, fault, approved, ...partsOf(name) }];

/** Where a picture comes in its screen: English first, then light, then the usual size. */
const place = (picture: Waiting): number =>
  Object.keys(LANGUAGES).indexOf(picture.language) * 4 +
  APPEARANCES.indexOf(picture.appearance) * 2 +
  Object.keys(SIZES).indexOf(picture.size);

function image(link: string, picture: Waiting, alt: string): string {
  const [width, height] = SIZES[picture.size];
  return `<img src="${safe(link)}" width="${width}" height="${height}" loading="lazy" alt="${safe(alt)}">`;
}

/** One picture that waits: the approved one, the one taken now, and the two laid over each other. */
function figure(picture: Waiting, approvedFolder: string): string {
  const { screen, language, appearance, size } = picture;
  const which = `${LANGUAGES[language]}, ${appearance}, ${size}`;
  const now = linkTo(`${picture.name}.png`);
  const panel = (label: string, link: string) =>
    `<div><span>${label}</span><a href="${safe(link)}">${image(link, picture, `${label}: ${screen}, ${which}`)}</a></div>`;
  const caption = `<figcaption><strong>${which}</strong> ${safe(picture.fault)}</figcaption>`;
  if (!picture.approved)
    return `<figure>${caption}<div class="panels alone">${panel("Now", now)}</div></figure>`;
  const approved = linkTo(approvedFolder, `${picture.name}.webp`);
  // Where the two pictures are the same the difference is black, so a change shows as light.
  const changed = `<div><span>What changed</span><div class="changed"><div>${image(approved, picture, "")}${image(now, picture, "")}</div></div></div>`;
  return `<figure>${caption}<div class="panels">${panel("Approved", approved)}${panel("Now", now)}${changed}</div></figure>`;
}

/** What the run took and how much of it waits. */
function summary(review: Review, waiting: readonly Waiting[]): string {
  const took = review.taken.length;
  const differ = waiting.filter((picture) => picture.approved).length;
  const counts = `${waiting.length} wait for the owner's yes: ${differ} differ from the approved picture and ${waiting.length - differ} have none yet.`;
  if (took >= review.expected) return `<p>The measured pass took ${took} pictures. ${counts}</p>`;
  return `<p>The measured pass took ${took} of its ${review.expected} pictures, so more may wait than this page shows. ${counts}</p>`;
}

/** The page of every picture that waits for the owner, by screen. */
export function reviewPage(review: Review): string {
  const waiting = review.taken.flatMap(waitingOf);
  const screens = Map.groupBy(waiting, (picture) => picture.screen);
  // The pass takes the screens in one order in each of its apps, so the first picture of each
  // screen, waiting or not, comes in that order whichever app is ahead.
  const order = new Set(review.taken.map(({ name }) => partsOf(name).screen));
  const shown = [...order].filter((screen) => screens.has(screen));
  const sections = shown.map((screen, index) => {
    const pictures = screens.get(screen) ?? [];
    const figures = pictures
      .toSorted((a, b) => place(a) - place(b))
      .map((picture) => figure(picture, review.approvedFolder));
    return {
      link: `<li><a href="#screen-${index}">${safe(screen)}</a> <span>${pictures.length}</span></li>`,
      section: `<section id="screen-${index}"><h2>${safe(screen)}</h2>${figures.join("\n")}</section>`,
    };
  });
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Pictures that wait</title>
<style>${STYLE}</style>
</head>
<body>
<header>
<h1>Pictures that wait</h1>
${summary(review, waiting)}
<nav><ul>
${sections.map(({ link }) => link).join("\n")}
</ul></nav>
</header>
<main>
${sections.map(({ section }) => section).join("\n")}
</main>
</body>
</html>
`;
}
