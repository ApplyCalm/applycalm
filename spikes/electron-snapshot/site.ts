// A made-up job application on two loopback servers. The form is served from
// 127.0.0.1 and its screening question from localhost, a different site, so
// Chromium puts the question in an out-of-process frame. Each server keeps
// what it received, which is the evidence that an act reached the page.
import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

export type Application = {
  name: string;
  email: string;
  country: string;
  consent: string;
  cvName: string;
  cvBytes: number;
  cvSha256: string;
};

export type Sites = {
  formUrl: string;
  applications: Application[];
  answers: string[];
  close: () => Promise<void>;
};

const formPage = (questionUrl: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Test Engineer at Fictional Widgets</title>
<style>
  body { font: 16px system-ui; margin: 24px; }
  label { display: block; margin: 12px 0; }
  .continue { display: inline-block; padding: 8px 16px; border-radius: 6px; background: #1d4ed8; color: #fff; cursor: pointer; }
  iframe { border: 1px solid #999; width: 420px; height: 110px; }
</style>
</head>
<body>
<main>
<h1>Test Engineer</h1>
<p>Fictional Widgets Ltd</p>
<form id="application">
  <label>Full name <input name="name" autocomplete="off"></label>
  <label>Email <input name="email" type="email" autocomplete="off"></label>
  <label>Country
    <select name="country">
      <option value="">Choose a country</option>
      <option>Egypt</option>
      <option>Jordan</option>
      <option>Morocco</option>
    </select>
  </label>
  <label>CV <input name="cv" type="file" accept=".pdf"></label>
  <label><input name="consent" type="checkbox" value="yes"> I agree to the privacy notice</label>
  <iframe src="${questionUrl}" title="Screening question"></iframe>
  <p><span class="continue" role="button" tabindex="0" id="continue">Continue</span></p>
</form>
<p id="status" role="status"></p>
</main>
<script>
  document.getElementById("continue").addEventListener("click", async () => {
    const response = await fetch("/apply", { method: "POST", body: new FormData(document.getElementById("application")) });
    document.getElementById("status").textContent = response.ok ? "Application received" : "Sending failed";
  });
</script>
</body>
</html>`;

const questionPage = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Screening question</title></head>
<body style="font: 16px system-ui">
<label>Years of testing experience <input id="years" inputmode="numeric"></label>
<button type="button" id="save">Save answer</button>
<span id="saved" role="status"></span>
<script>
  document.getElementById("save").addEventListener("click", async () => {
    const body = new URLSearchParams({ years: document.getElementById("years").value });
    const response = await fetch("/answer", { method: "POST", body });
    document.getElementById("saved").textContent = response.ok ? "Saved" : "Not saved";
  });
</script>
</body>
</html>`;

const readBody = async (request: IncomingMessage) => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
};

// Node's Request parses multipart bodies, so the file arrives as the page sent it.
const parseForm = async (request: IncomingMessage) =>
  new Request("http://form.invalid/", {
    method: "POST",
    headers: { "content-type": request.headers["content-type"] ?? "" },
    body: await readBody(request),
  }).formData();

const field = (data: { get: (key: string) => unknown }, key: string) => {
  const value = data.get(key);
  return typeof value === "string" ? value : "";
};

type Handler = (request: IncomingMessage, response: ServerResponse) => Promise<void>;

// A failed request answers 500, so the page shows the failure and the round fails.
const serve = (handler: Handler) =>
  createServer((request, response) => {
    handler(request, response).catch((cause: unknown) => {
      response.writeHead(500).end(String(cause));
    });
  });

const listen = (server: Server, host: string) =>
  new Promise<number>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, host, () => {
      const address = server.address();
      if (address === null || typeof address === "string") reject(new Error("No port"));
      else resolve(address.port);
    });
  });

const stop = (server: Server) =>
  new Promise<void>((resolve) => {
    server.closeAllConnections();
    server.close(() => resolve());
  });

export async function startSites(): Promise<Sites> {
  const applications: Application[] = [];
  const answers: string[] = [];

  const question = serve(async (request, response) => {
    if (request.method === "POST" && request.url === "/answer") {
      const form = new URLSearchParams((await readBody(request)).toString("utf8"));
      answers.push(form.get("years") ?? "");
      response.writeHead(204).end();
      return;
    }
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(questionPage);
  });
  const questionPort = await listen(question, "localhost");

  const form = serve(async (request, response) => {
    if (request.method === "POST" && request.url === "/apply") {
      const data = await parseForm(request);
      const cv = data.get("cv");
      const bytes = cv instanceof File ? Buffer.from(await cv.arrayBuffer()) : Buffer.alloc(0);
      applications.push({
        name: field(data, "name"),
        email: field(data, "email"),
        country: field(data, "country"),
        consent: field(data, "consent"),
        cvName: cv instanceof File ? cv.name : "",
        cvBytes: bytes.length,
        cvSha256: createHash("sha256").update(bytes).digest("hex"),
      });
      response.writeHead(204).end();
      return;
    }
    const page = formPage(`http://localhost:${questionPort}/`);
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page);
  });
  const formPort = await listen(form, "127.0.0.1");

  return {
    formUrl: `http://127.0.0.1:${formPort}/`,
    applications,
    answers,
    close: async () => {
      await Promise.all([stop(form), stop(question)]);
    },
  };
}
