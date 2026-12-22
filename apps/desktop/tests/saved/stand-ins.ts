// Made-up answers for the services a Greenhouse form's page asks as a person fills it: the city
// search, and the store that takes a CV before the form is sent. The page's own script calls them,
// and a copy cannot hold them, since each answer depends on what was typed.
interface City {
  readonly city: string;
  readonly region: string;
  readonly country: string;
  readonly code: string;
}

const CITIES: readonly City[] = [
  { city: "Dublin", region: "Ohio", country: "United States", code: "us" },
  { city: "Dublin", region: "Dublin", country: "Ireland", code: "ie" },
  { city: "Dublin", region: "California", country: "United States", code: "us" },
  { city: "Dubai", region: "Dubai", country: "United Arab Emirates", code: "ae" },
  { city: "London", region: "England", country: "United Kingdom", code: "gb" },
];

const labelOf = ({ city, region, country }: City) =>
  city === region ? `${city}, ${country}` : `${city}, ${region}, ${country}`;

/** The city search's answer for `typed`, in the shape of the Pelias service Greenhouse asks. */
function citiesFor(typed: string) {
  const words = typed.toLowerCase();
  const found = CITIES.filter((one) => labelOf(one).toLowerCase().startsWith(words));
  const features = found.map((one, at) => ({
    type: "Feature",
    geometry: { type: "Point", coordinates: [0, 0] },
    properties: {
      id: `made-up-${at}${one.code}`,
      layer: "locality",
      locality: one.city,
      region: one.region,
      country: one.country,
      country_code: one.code.toUpperCase(),
      label: labelOf(one),
    },
  }));
  return { type: "FeatureCollection", features };
}

export const CV_STORE = "https://cv-store.example";

/** Where each file field's upload goes, in the shape Greenhouse gives it. */
function uploadsFor(fields: readonly string[]) {
  const each = fields.map((field) => [
    field,
    { fields: { made_up: "yes" }, key: `${field}-{unique_id}` },
  ]);
  return { url: CV_STORE, ...Object.fromEntries(each) };
}

/** The made-up answer to a GET of `address`, or nothing when a copy or a miss answers it. */
export function standInFor(address: string): unknown {
  const url = new URL(address);
  if (url.host === "api-geocode-earth-proxy.greenhouse.io")
    return citiesFor(url.searchParams.get("text") ?? "");
  if (url.pathname === "/uncacheable_attributes/presigned_fields")
    return uploadsFor(url.searchParams.getAll("fields[]"));
  return undefined;
}
