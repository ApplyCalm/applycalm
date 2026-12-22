// Which pages of the browser are a job's own, so its delete closes those and no other.
import { onConfirmedSite } from "@applycalm/browser-engine/guard/site";

const pathOf = (url: URL) => url.pathname.replace(/\/+$/u, "");

/** Whether a path's last part holds a digit, as a job's number does and a list of jobs does not. */
const namesOneJob = (path: string) => /\d[^/]*$/u.test(path);

/** Whether `page` names no other job than `job` does in what follows their path. */
function sameJob(page: URL, job: URL): boolean {
  if (job.hash.startsWith("#/") && page.hash !== job.hash) return false;
  // A list of jobs and one of them can share a path, and differ by a number in the query alone.
  const byPath = namesOneJob(pathOf(job));
  return [...job.searchParams].every(([name, value]) => {
    const given = page.searchParams.get(name);
    return given === null ? byPath || !/\d/u.test(value) : given === value;
  });
}

/**
 * Whether the page at `address` is one of the job's own pages at `own`, or one under it, such as
 * its thank-you page. One host lists the jobs of many employers, so the host alone says nothing.
 */
export function isOwnPage(address: string, own: readonly string[]): boolean {
  const page = URL.parse(address);
  if (page === null) return false;
  return own.some((one) => {
    const job = URL.parse(one);
    if (job === null || !onConfirmedSite(address, [one])) return false;
    const path = pathOf(job);
    const under = namesOneJob(path) && page.pathname.startsWith(`${path}/`);
    return (under || pathOf(page) === path) && sameJob(page, job);
  });
}
