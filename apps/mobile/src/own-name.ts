// What this phone calls itself, which the computer shows beside Allow.

interface Device {
  readonly brand: string;
  readonly model: string;
}

const LONGEST = 60;
/** Plain letters only, as the computer refuses a name with a mark that could disguise it. */
const plain = (text: string) => text.replaceAll(/[^\x20-\x7e]/g, "").trim();

/** Such as "Google Pixel 10a". A model that already names its brand is not said twice. */
export function ownName({ brand, model }: Device, otherwise: string): string {
  const [maker, name] = [plain(brand), plain(model)];
  const full = name.toLowerCase().startsWith(maker.toLowerCase()) ? name : `${maker} ${name}`;
  const cut = full.trim().slice(0, LONGEST).trim();
  return cut === "" ? otherwise : cut.charAt(0).toUpperCase() + cut.slice(1);
}
