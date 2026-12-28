// Where a test build's own server answers for the systems with public job lists (ARCHITECTURE §6.4).

/** The addresses there and back: a system's host is a folder of that server. */
export const standsAt = (standIn: string | undefined) => ({
  to: (address: string) =>
    standIn === undefined ? address : address.replace(/^https:\/\//, `${standIn}/`),
  from: (address: string) =>
    standIn !== undefined && address.startsWith(`${standIn}/`)
      ? address.slice(standIn.length + 1)
      : address,
});
