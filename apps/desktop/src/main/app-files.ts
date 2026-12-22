// Serves the page's own files on the app's scheme, each with the page's Content-Security-Policy.
import { extname } from "node:path";
import { APP_HOST } from "./app-address.ts";
import { assetPath, CONTENT_TYPES, readAsset } from "./asset-path.ts";

/** Answers a request for a file of `folder`, and 404 for anything else. */
export const serveFilesOf =
  (folder: string, policy: string) =>
  async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    const file = url.host === APP_HOST ? assetPath(folder, url.pathname) : undefined;
    const type = file === undefined ? undefined : CONTENT_TYPES[extname(file)];
    const body = file === undefined || type === undefined ? undefined : await readAsset(file);
    if (body === undefined || type === undefined) return new Response(null, { status: 404 });
    return new Response(body, {
      headers: { "content-type": type, "content-security-policy": policy },
    });
  };
