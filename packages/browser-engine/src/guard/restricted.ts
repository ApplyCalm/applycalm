// Layer 5 of the action guard (ARCHITECTURE §4.4): sites where the agent does nothing. The list is
// compiled into the app, and no playbook or setting changes it.
const RESTRICTED = ["linkedin.com", "indeed.com"] as const;

/** True for a restricted site or any of its subdomains, however its host is written. */
export function isRestricted(host: string): boolean {
  const name = host.toLowerCase().replace(/\.$/, "");
  return RESTRICTED.some((site) => name === site || name.endsWith(`.${site}`));
}
