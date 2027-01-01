// The words a posting's page shows, read from its HTML with no browser, so a line the page only
// keeps for later, such as "no longer open" in a template, closes no open posting.
const plain = (words: string) => words.replaceAll(/\s+/g, " ").trim().toLowerCase();

const RAW = new Set(["script", "style"]);
const KEPT = new Set(["template", "noscript", ...RAW]);
// Elements that hold nothing, so no closing tag ends them.
const EMPTY = new Set(
  "area base br col embed hr img input link meta param source track wbr".split(" "),
);
// A tag's name and the rest of it, where a quoted value may hold a ">".
const TAG = /^([/!?]?[a-z][a-z0-9-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>?/i;
// A comment, or a script or style, where "<!--" starts none. One that never ends takes the rest, so no
// text is searched for its end more than once.
const SKIPPED = /<(script|style)(?=[\s/>])[\s\S]*?(?:<\/\1\s*>|$)|<!--[\s\S]*?(?:-->|$)/gi;
const ATTRIBUTE = /([^\s=/"']+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"']+))?/g;
const UNSEEN = /display\s*:\s*none|visibility\s*:\s*hidden/i;

// Tags at which an open paragraph ends, though nothing closes it.
const ENDS_P = new Set(
  (
    "address article aside blockquote body center dd details dialog div dl dt fieldset figcaption " +
    "figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr li main menu nav ol p pre search section " +
    "summary table td th ul"
  ).split(" "),
);
// Elements that keep the tags they hold from ending the paragraph around them.
const SHIELDS = new Set(["button", "foreignobject", "noscript", "object", "template"]);

/** Whether the element `name` with `attributes` shows nothing of what it holds. */
function hides(name: string, attributes: string): boolean {
  if (KEPT.has(name)) return true;
  if (EMPTY.has(name)) return false;
  return [...attributes.matchAll(ATTRIBUTE)].some(([, attribute = "", value = ""]) => {
    const of = attribute.toLowerCase();
    return of === "hidden" || (of === "style" && UNSEEN.test(value));
  });
}

/** An element being read, and how many of its name are open, itself among them. */
interface Open {
  readonly name: string;
  open: number;
}

/** The text `page` shows, without its tags and what it keeps hidden. */
function textShown(page: string): string {
  const [first = "", ...parts] = page.replaceAll(SKIPPED, "").split("<");
  const shown = [first];
  // The hidden element being read, then an element in it that shields it.
  let hidden: readonly Open[] = [];
  let drawings = 0;
  for (const part of parts) {
    const [tag = "", found = "", attributes = ""] = TAG.exec(part) ?? [];
    const closes = found.startsWith("/");
    const name = found.replace("/", "").toLowerCase();
    // Only in a drawing does a "/" at a tag's end close it.
    const alone = attributes.endsWith("/") && (drawings > 0 || name === "svg");
    if (name === "svg" && !alone) drawings += closes ? -1 : 1;
    if (hidden.at(-1)?.name === "p" && ENDS_P.has(name)) hidden = [];
    const inP = hidden.at(-1)?.name === "p";
    if (
      !closes &&
      !alone &&
      (inP ? SHIELDS.has(name) : hidden.length === 0 && hides(name, attributes))
    )
      hidden = [...hidden, { name, open: 0 }];
    const inside = hidden.at(-1);
    if (inside?.name === name && !alone && (closes || !RAW.has(name) || inside.open === 0))
      inside.open += closes ? -1 : 1;
    if (inside?.open === 0) hidden = hidden.slice(0, -1);
    if (hidden.length === 0) shown.push(part.slice(tag.length));
  }
  return shown.join("");
}

const NAMED = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  ndash: "–",
  mdash: "—",
  hellip: "…",
} as const;
const WINDOWS = new TextDecoder("windows-1252");
const isNamed = (name: string): name is keyof typeof NAMED => Object.hasOwn(NAMED, name);

function decoded(mark: string, name: string): string {
  if (!name.startsWith("#")) return isNamed(name) ? NAMED[name] : mark;
  const code = Number.parseInt(name.slice(1).replace(/^x/i, "0x"));
  if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return "�";
  // Browsers read these as the signs of Windows, which older pages wrote.
  if (code >= 128 && code < 160) return WINDOWS.decode(Uint8Array.of(code));
  return String.fromCodePoint(code);
}

/** The text of a part of a posting, each line of its lists apart from the next. */
export const shownIn = (html: string): string =>
  textShown(html.replaceAll(/<\/?(?:li|p|div|br|h[1-6])(?=[\s/>])/gi, " $&"))
    .replaceAll(/&(#(?:\d+|x[\da-f]+)|[a-z]{2,6});/gi, decoded)
    .replaceAll(/\s+/g, " ")
    .trim();

/** Whether `page` shows `words`, however it spaces or capitalises them. */
export const showsWords = (page: string, words: string): boolean =>
  shownIn(page).toLowerCase().includes(plain(words));
