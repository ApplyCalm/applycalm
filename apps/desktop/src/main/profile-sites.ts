// The names of the sites a browser profile keeps cookies of, as the person is shown them.

/**
 * `domains` as names of sites: with no leading dot or "www.", each once, and a site's own
 * subdomains under it, as "login.example.com" is under "example.com" where both are there.
 */
export function sitesOf(domains: readonly string[]): string[] {
  const names = new Set(domains.map((domain) => domain.replace(/^\./u, "").replace(/^www\./u, "")));
  const under = (name: string) => [...names].some((other) => name.endsWith(`.${other}`));
  return [...names].filter((name) => !under(name)).toSorted();
}
