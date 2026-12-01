// What the person typed in the browser's address field, read as the page to open.
const OPENS: ReadonlySet<string> = new Set(["http:", "https:"]);
const SCHEME = /^[a-z][a-z\d+.-]*:/i;
// "localhost:4173" starts like a scheme, so a name followed by a port is read as a host.
const HOST_AND_PORT = /^[^:/]+:\d+(?:[/?#]|$)/;

function withScheme(text: string): { readonly url: string; readonly typedScheme: boolean } {
  const typedScheme = SCHEME.test(text) && !HOST_AND_PORT.test(text);
  return { url: typedScheme ? text : `https://${text}`, typedScheme };
}

/**
 * The page to open, or undefined when the text is not an address the browser may open. Only
 * http and https open, so no file, script or page of the app's own opens from the field.
 */
export function addressToOpen(typed: string): URL | undefined {
  const text = typed.trim();
  if (text === "" || /\s/.test(text)) return undefined;
  const { url, typedScheme } = withScheme(text);
  if (!URL.canParse(url)) return undefined;
  const address = new URL(url);
  if (!OPENS.has(address.protocol)) return undefined;
  // A name and password in the address would go to the site without the person seeing it.
  if (address.username !== "" || address.password !== "") return undefined;
  const named = address.hostname.includes(".") || address.hostname === "localhost";
  return typedScheme || named ? address : undefined;
}
