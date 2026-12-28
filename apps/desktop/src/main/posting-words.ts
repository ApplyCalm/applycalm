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

/** Whether the element `name` with `attributes` shows nothing of what it holds. */
function hides(name: string, attributes: string): boolean {
  if (KEPT.has(name)) return true;
  if (EMPTY.has(name)) return false;
  return [...attributes.matchAll(ATTRIBUTE)].some(([, attribute = "", value = ""]) => {
    const of = attribute.toLowerCase();
    return of === "hidden" || (of === "style" && UNSEEN.test(value));
  });
}

/** The text `page` shows, without its tags and what it keeps hidden. */
function textShown(page: string): string {
  const [first = "", ...parts] = page.replaceAll(SKIPPED, "").split("<");
  const shown = [first];
  // The hidden element being read, and how many of its name are open, itself among them.
  let inside: { readonly name: string; open: number } | undefined;
  let drawings = 0;
  for (const part of parts) {
    const [tag = "", found = "", attributes = ""] = TAG.exec(part) ?? [];
    const closes = found.startsWith("/");
    const name = found.replace("/", "").toLowerCase();
    // Only in a drawing does a "/" at a tag's end close it.
    const alone = attributes.endsWith("/") && (drawings > 0 || name === "svg");
    if (name === "svg" && !alone) drawings += closes ? -1 : 1;
    // A paragraph ends the one before it.
    if (inside?.name === "p" && found === "p") inside = undefined;
    if (inside === undefined && !closes && !alone && hides(name, attributes))
      inside = { name, open: 0 };
    if (inside?.name === name && !alone && (closes || !RAW.has(name) || inside.open === 0))
      inside.open += closes ? -1 : 1;
    if (inside !== undefined && inside.open > 0) continue;
    inside = undefined;
    shown.push(part.slice(tag.length));
  }
  return shown.join("");
}

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " } as const;
const isNamed = (name: string): name is keyof typeof NAMED => name in NAMED;

/** The text of a part of a posting, each line of its lists apart from the next. */
export const shownIn = (html: string): string =>
  textShown(html.replaceAll(/<\/?(?:li|p|div|br|h[1-6])(?=[\s/>])/gi, " $&"))
    .replaceAll(/&(#?\w{2,4});/g, (mark, name: string) => (isNamed(name) ? NAMED[name] : mark))
    .replaceAll(/\s+/g, " ")
    .trim();

/** Whether `page` shows `words`, however it spaces or capitalises them. */
export const showsWords = (page: string, words: string): boolean =>
  plain(textShown(page)).includes(plain(words));
