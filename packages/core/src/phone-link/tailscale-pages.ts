/** Where the person gets Tailscale, on Tailscale's own pages. The app opens one as they press a
 * button, in their own browser or store, and asks Tailscale for nothing by itself. */
export const TAILSCALE_PAGES = {
  computer: "https://tailscale.com/download",
  iPhone: "https://apps.apple.com/app/tailscale/id1470499037",
  android: "https://play.google.com/store/apps/details?id=com.tailscale.ipn",
} as const;
