// The local servers these tests stand for public sites. The files here share one process, so each
// adds its own server to those the others allowed.
import { allowLocalSites } from "@applycalm/browser-engine/guard/public";

const allowed: string[] = [];

export function allowLocalSite(origin: string): void {
  allowed.push(origin);
  allowLocalSites(allowed);
}
