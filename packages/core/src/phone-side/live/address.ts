/** The address of a page as the person reads it: its site in full, and what comes after. */
export function splitAddress(address: string): { readonly site: string; readonly rest: string } {
  const [, server = "", rest = ""] = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)(.*)$/iu.exec(address) ?? [];
  if (server === "") return { site: "", rest: address };
  // What stands before an @ is a name to sign in with, which can be made to look like a site.
  const site = server.slice(server.lastIndexOf("@") + 1);
  return { site, rest: rest === "/" ? "" : rest };
}
