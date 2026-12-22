/** Sample values for every `{{name}}` interpolation in a message. */
export function sampleValues(message: string): Record<string, string> {
  const names = [...message.matchAll(/\{\{\s*([^}\s]+)\s*\}\}/g)].flatMap(([, name]) => name ?? []);
  return Object.fromEntries(names.map((name) => [name, `SAMPLE_${name}`]));
}
