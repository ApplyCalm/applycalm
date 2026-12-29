// Made-up answers for the services a form's page asks as a person fills it: the city search, and
// the store that takes a CV before the form is sent. The page's own script calls them, and a copy
// cannot hold them, since each answer depends on what was typed.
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

const citiesFor = (typed: string) =>
  CITIES.filter((one) => labelOf(one).toLowerCase().startsWith(typed.toLowerCase()));

/** The city search's answer for `typed`, in the shape of the Pelias service Greenhouse asks. */
function placesFor(typed: string) {
  const features = citiesFor(typed).map((one, at) => ({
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

/** The places Ashby's page is offered for `typed`, in the shape its own server gives them. */
export function placesNamed(typed: string) {
  const suggestions = citiesFor(typed).map((one) => ({
    __typename: "AutocompleteLocation",
    name: labelOf(one),
    geoLocationPath: [
      {
        __typename: "GeoLocation",
        name: one.city,
        type: "City",
        providerLocationId: `made-up ${labelOf(one)}`,
      },
    ],
  }));
  return { __typename: "AutocompleteLocationResult", suggestions };
}

const SCHOOLS = ["Trinity College Dublin", "Trinity University", "University College Dublin"];

/** The schools Ashby's page is offered for `typed`. */
export const schoolsNamed = (typed: string) =>
  SCHOOLS.filter((name) => name.toLowerCase().includes(typed.toLowerCase())).map((name) => ({
    __typename: "CanonicalSchool",
    id: `made-up ${name}`,
    name,
    domain: "school.example",
    country: "Ireland",
  }));

export const CV_STORE = "https://cv-store.example";

/** What Lever answers a CV with: what it read in the file, here wrong, as a real parser's can be. */
const LEVER_READ = {
  name: "Wrong Name",
  email: "wrong@example.com",
  phone: "0000000000",
  position: "Wrong Company",
  location: { name: "Wrong City" },
  links: [{ domain: "linkedin.com", url: "https://www.linkedin.com/in/wrong" }],
  resumeStorageId: "made-up",
};

/** The answer of the store a page sends a chosen CV to, or nothing for any other address. */
export function storedBy(address: string): { status: number; body: string } | undefined {
  if (new URL(address).origin === CV_STORE) return { status: 201, body: "" };
  if (address === "https://jobs.lever.co/parseResume")
    return { status: 200, body: JSON.stringify(LEVER_READ) };
  return undefined;
}

/** Where each file field's upload goes, in the shape Greenhouse gives it. */
function uploadsFor(fields: readonly string[]) {
  const each = fields.map((field) => [
    field,
    { fields: { made_up: "yes" }, key: `${field}-{unique_id}` },
  ]);
  return { url: CV_STORE, ...Object.fromEntries(each) };
}

/** The countries BambooHR's page loads as it opens, too late for the copy to hold them. */
const COUNTRIES = { success: true, data: { "1": "Egypt", "2": "Ireland", "3": "Qatar" } };

const SMART_PLACES = "/oneclick-ui/api/location/autocomplete";

/** The places SmartRecruiters' page is offered for `typed`, in the shape its script reads. */
const smartPlacesFor = (typed: string) =>
  citiesFor(typed).map((one) => ({
    id: `made-up ${labelOf(one)}`,
    text: labelOf(one),
    city: one.city,
    country: one.country,
    countryCode: one.code,
  }));

/** The made-up answer to a GET of `address`, or nothing when a copy or a miss answers it. */
export function standInFor(address: string): unknown {
  const url = new URL(address);
  if (url.host === "api-geocode-earth-proxy.greenhouse.io")
    return placesFor(url.searchParams.get("text") ?? "");
  if (url.host === "jobs.lever.co" && url.pathname === "/searchLocations")
    return citiesFor(url.searchParams.get("text") ?? "").map((one) => ({ name: labelOf(one) }));
  if (url.host === "jobs.smartrecruiters.com" && url.pathname === SMART_PLACES)
    return smartPlacesFor(url.searchParams.get("q") ?? "");
  if (url.pathname === "/ajax/get_countries") return COUNTRIES;
  if (url.pathname === "/uncacheable_attributes/presigned_fields")
    return uploadsFor(url.searchParams.getAll("fields[]"));
  return undefined;
}
