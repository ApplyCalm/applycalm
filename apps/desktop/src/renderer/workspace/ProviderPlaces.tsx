/**
 * Where a person's Codex would send their text: each address on its own line, as the site card shows
 * a host, so an Arabic page never reads two addresses in the wrong order.
 */
export function ProviderPlaces({ provider }: { readonly provider: string }) {
  return provider.split("\n").map((place) => (
    <p key={place} className="text-body font-medium break-all">
      <bdi>{place}</bdi>
    </p>
  ));
}
