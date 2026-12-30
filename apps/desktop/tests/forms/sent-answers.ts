// What the made-up sites of person-sends.html answer a form with, each as a real system does: with
// JSON, with a redirect to a page of thanks, with an error page that says 200, or with a sign-in.
import type { ServerResponse } from "node:http";

const HTML = { "content-type": "text/html; charset=utf-8" };
const page = (title: string, body: string, language = "en") =>
  `<!doctype html><html lang="${language}"${language === "ar" ? ' dir="rtl"' : ""}><meta charset="utf-8"><title>${title}</title><main>${body}</main></html>`;

const FORM =
  '<form action="/sent/error" method="post"><label>Full name <input name="name"></label><label>Email <input name="email"></label><button>Submit application</button></form>';

const PAGES: Readonly<Record<string, string>> = {
  "/sent/thanks": page("Orchard Lane", "<h1>Thank you for applying</h1><p>We read every form.</p>"),
  // The words of thanks stand on it too, as a condition.
  "/sent/error": page(
    "Orchard Lane",
    `<p>Please correct the errors below.</p><p>Once your application has been submitted, we write to you.</p>${FORM}`,
  ),
  "/sent/sign-in": page(
    "My applications",
    "<h1>Welcome back</h1><ul><li>Field engineer</li><li>Application submitted</li></ul>",
  ),
  "/sent/results": page("Results", "<h1>3 jobs</h1><p>Field engineer</p>"),
  "/sent/saved": page(
    "Step 2",
    '<h1>Step 2 of 3</h1><p>Your answers are saved.</p><a href="/sent/thanks">Baker, sent in May</a>',
  ),
  // The form was only saved, and the page tells of an application of another day.
  "/sent/mine": page(
    "My applications",
    "<h1>My applications</h1><h2>Baker</h2><p>Your application has been submitted.</p>",
  ),
};

/** How long a slow site takes, as one that refuses a form its page already gave thanks for. */
const SLOW_MS = 1500;

/**
 * Gives what answers a form or a page of the made-up sites of one server, and says whether `path` is
 * one of theirs. The site leaves its first form at /sent/second with no answer, as a busy one does.
 */
export function sentAnswers(): (path: string, response: ServerResponse) => boolean {
  let waited = false;
  return (path, response) => {
    if (path !== "/sent/second" || waited) return answerSent(path, response);
    waited = true;
    return true;
  };
}

function answerSent(path: string, response: ServerResponse): boolean {
  const found = PAGES[path];
  if (found !== undefined) response.writeHead(200, HTML).end(found);
  else if (path === "/sent/redirect") response.writeHead(303, { location: "/sent/thanks" }).end();
  else if (path === "/sent/second") response.writeHead(200, HTML).end(PAGES["/sent/thanks"]);
  else if (path === "/sent/json")
    response.writeHead(200, { "content-type": "application/json" }).end('{"ok":true}');
  else if (path === "/sent/slow") setTimeout(() => response.writeHead(204).end(), SLOW_MS);
  else if (path === "/sent/broken" || path === "/sent/refused")
    response.writeHead(500, { "content-type": "application/json" }).end('{"ok":false}');
  else if (path === "/sent/late-refusal") setTimeout(() => response.writeHead(422).end(), SLOW_MS);
  else return false;
  return true;
}
